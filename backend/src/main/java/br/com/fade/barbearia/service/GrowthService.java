package br.com.fade.barbearia.service;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.MessageChannel;
import br.com.fade.barbearia.domain.MessageStatus;
import br.com.fade.barbearia.domain.RetentionMath;
import br.com.fade.barbearia.domain.TimeUtil;
import br.com.fade.barbearia.entity.AutomationSettings;
import br.com.fade.barbearia.entity.BarbershopSettings;
import br.com.fade.barbearia.entity.ContactHistory;
import br.com.fade.barbearia.entity.Customer;
import br.com.fade.barbearia.entity.OutboundMessage;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.AutomationSettingsRepository;
import br.com.fade.barbearia.repository.ContactHistoryRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.OutboundMessageRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Painel de crescimento: clientes que não voltaram (com mensagem pronta e link de WhatsApp), expediente,
 * pacotes, comissões do mês, lembretes/lista de espera e estado das integrações. Também guarda as
 * configurações de automação e o pedido de reenvio de mensagens.
 */
@Service
public class GrowthService implements ActionHandler {
    private static final Set<String> ACTIONS = Set.of("growth.automations", "growth.retry-message");
    private static final EnumSet<AppointmentStatus> OPEN = EnumSet.of(AppointmentStatus.PENDING, AppointmentStatus.CONFIRMED);

    private final CustomerRepository customers;
    private final AppointmentRepository appointments;
    private final ContactHistoryRepository contacts;
    private final OutboundMessageRepository messages;
    private final AutomationSettingsRepository automation;
    private final ProfessionalService professionals;
    private final PackageService packages;
    private final SettingsService settings;
    private final AppProperties props;
    private final ObjectProvider<JavaMailSender> mail;
    private final Audit audit;
    private final Clock clock;

    public GrowthService(
            CustomerRepository customers,
            AppointmentRepository appointments,
            ContactHistoryRepository contacts,
            OutboundMessageRepository messages,
            AutomationSettingsRepository automation,
            ProfessionalService professionals,
            PackageService packages,
            SettingsService settings,
            AppProperties props,
            ObjectProvider<JavaMailSender> mail,
            Audit audit,
            Clock clock) {
        this.customers = customers;
        this.appointments = appointments;
        this.contacts = contacts;
        this.messages = messages;
        this.automation = automation;
        this.professionals = professionals;
        this.packages = packages;
        this.settings = settings;
        this.props = props;
        this.mail = mail;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public Set<String> actions() {
        return ACTIONS;
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        return "growth.automations".equals(action) ? saveAutomation(p, actor) : retry(p, actor);
    }

    public boolean emailConfigured() {
        return props.mail().configured() && mail.getIfAvailable() != null;
    }

    private Map<String, Object> saveAutomation(Payload p, String actor) {
        boolean reminders = p.bool("reminders");
        int reminderHours = p.integer("reminderHours", 1, 72);
        MessageChannel channel = p.enumValue("channel", MessageChannel::fromValue);
        boolean waitlist = p.bool("waitlist");
        int depositPercent = p.integer("depositPercent", 0, 100);
        if ((reminders || waitlist)
                && !(channel == MessageChannel.EMAIL ? emailConfigured() : props.whatsappConfigured())) {
            throw new DomainException("Configure o canal de envio no servidor antes de ativá-lo.");
        }
        if (waitlist && channel != MessageChannel.WHATSAPP) {
            throw new DomainException("Selecione o canal WhatsApp para os avisos de vagas.");
        }
        if (depositPercent > 0 && !props.paymentConfigured()) {
            throw new DomainException("Configure o Mercado Pago no servidor antes de ativar o sinal.");
        }
        AutomationSettings a = settings.automation();
        a.setReminders(reminders);
        a.setReminderHours(reminderHours);
        a.setChannel(channel);
        a.setWaitlist(waitlist);
        a.setDepositPercent(depositPercent);
        automation.save(a);
        audit.record("automations.saved", "1", actor);
        return Rows.ok();
    }

    private Map<String, Object> retry(Payload p, String actor) {
        String id = p.str("id", 1, 100);
        OutboundMessage m = messages.findById(id).orElse(null);
        if (m != null && m.getStatus() == MessageStatus.FAILED) {
            m.setStatus(MessageStatus.QUEUED);
            m.setAttempts(0);
            m.setLastError(null);
            messages.save(m);
        }
        audit.record("message.retry_requested", id, actor);
        return Rows.ok();
    }

    /** Estado das integrações externas (sem expor segredos). */
    public Map<String, Object> connections() {
        return Rows.of("email", emailConfigured(), "whatsapp", props.whatsappConfigured(), "payment", props.paymentConfigured());
    }

    /** {@code GET /api/growth?days=}: dados do painel Crescimento. */
    @Transactional
    public Map<String, Object> growthData(int days) {
        BarbershopSettings s = settings.current();
        Instant now = clock.instant();
        ZoneId zone = settings.zone();
        LocalDate today = settings.today();
        YearMonth month = YearMonth.from(today);
        Instant from = TimeUtil.startOfDay(month.atDay(1), zone);
        Instant to = TimeUtil.startOfDay(today.plusDays(1), zone);
        List<Map<String, Object>> sent = new ArrayList<>();
        for (OutboundMessage m : messages.findTop30ByOrderByCreatedAtDesc()) {
            sent.add(RowMapper.message(m));
        }
        return Rows.of(
                "professionals", professionals.list(),
                "hours", professionals.hours(),
                "packages", packages.packageRows(),
                "purchases", packages.purchaseRows(),
                "automations", RowMapper.automation(settings.automation()),
                "messages", sent,
                "connections", connections(),
                "returning", returning(s, today, days, now),
                "commissions", professionals.commissionRows(from, to, null));
    }

    /** Lista de clientes a recuperar (mesma regra do painel Crescimento). */
    @Transactional
    public List<Map<String, Object>> returningCustomers(int days) {
        return returning(settings.current(), settings.today(), days, clock.instant());
    }

    /**
     * Clientes com atendimento concluído, sem reserva futura, cuja última visita foi há {@code days} dias ou mais.
     * Para quem autorizou contato, traz mensagem pronta e link do WhatsApp (o envio é sempre uma decisão humana).
     */
    List<Map<String, Object>> returning(BarbershopSettings s, LocalDate today, int days, Instant now) {
        ZoneId zone = settings.zone();
        Set<String> hasFuture = new HashSet<>();
        for (var a : appointments.findByStatusInAndStartAtAfter(OPEN, now)) {
            hasFuture.add(a.getCustomerId());
        }
        record Visit(String customerId, LocalDate last, long count, Instant lastAt) {
        }
        List<Visit> candidates = new ArrayList<>();
        for (AppointmentRepository.VisitAggregate v : appointments.visitAggregates(AppointmentStatus.COMPLETED)) {
            LocalDate last = TimeUtil.dayKey(v.getLastVisit(), zone);
            if (!hasFuture.contains(v.getCustomerId()) && RetentionMath.isLapsed(last, today, days)) {
                candidates.add(new Visit(v.getCustomerId(), last, v.getVisits(), v.getLastVisit()));
            }
        }
        candidates.sort(Comparator.comparing(Visit::lastAt));
        Map<String, Customer> byId = new HashMap<>();
        customers.findAllById(candidates.stream().map(Visit::customerId).toList()).forEach(c -> byId.put(c.getId(), c));
        Map<String, Instant> lastContact = new HashMap<>();
        for (ContactHistory h : contacts.findByCustomerIdIn(candidates.stream().map(Visit::customerId).toList())) {
            lastContact.merge(h.getCustomerId(), h.getCreatedAt(), (a, b) -> a.isAfter(b) ? a : b);
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (Visit v : candidates) {
            Customer c = byId.get(v.customerId());
            if (c == null || c.getPhone().startsWith("removed-")) {
                continue;
            }
            long away = RetentionMath.daysSince(v.last(), today);
            String message = c.isCommunication() ? RetentionMath.defaultMessage(c.getName(), s.getName(), away) : null;
            Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("id", c.getId());
            row.put("name", c.getName());
            row.put("phone", c.getPhone());
            row.put("communication", c.isCommunication());
            row.put("last_visit", Rows.iso(v.lastAt()));
            row.put("visits", v.count());
            row.put("days_away", away);
            row.put("last_contact", Rows.iso(lastContact.get(c.getId())));
            row.put("message", message);
            row.put("whatsapp_url", message == null ? null : RetentionMath.whatsappUrl(c.getPhone(), message));
            out.add(row);
            if (out.size() >= 100) {
                break;
            }
        }
        return out;
    }
}
