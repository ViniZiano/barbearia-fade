package br.com.fade.barbearia.service;

import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.FinanceMath;
import br.com.fade.barbearia.domain.Hashing;
import br.com.fade.barbearia.domain.PaymentMethod;
import br.com.fade.barbearia.domain.AppointmentStatus;
import br.com.fade.barbearia.entity.Appointment;
import br.com.fade.barbearia.entity.AppointmentItem;
import br.com.fade.barbearia.entity.PackagePurchase;
import br.com.fade.barbearia.entity.PackageRedemption;
import br.com.fade.barbearia.entity.Payment;
import br.com.fade.barbearia.entity.Refund;
import br.com.fade.barbearia.entity.ServicePackage;
import br.com.fade.barbearia.repository.AppointmentItemRepository;
import br.com.fade.barbearia.repository.AppointmentRepository;
import br.com.fade.barbearia.repository.BarberServiceRepository;
import br.com.fade.barbearia.repository.CustomerRepository;
import br.com.fade.barbearia.repository.PackagePurchaseRepository;
import br.com.fade.barbearia.repository.PackageRedemptionRepository;
import br.com.fade.barbearia.repository.PaymentRepository;
import br.com.fade.barbearia.repository.RefundRepository;
import br.com.fade.barbearia.repository.ServicePackageRepository;
import br.com.fade.barbearia.web.Payload;
import br.com.fade.barbearia.web.Rows;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Pacotes de serviços pré-pagos (ex.: 5 cortes): cadastro, venda com recebimento no ato, uso dos créditos em
 * atendimentos concluídos e revogação com devolução (só para pacotes sem uso). Separado da fidelidade.
 */
@Service
public class PackageService implements ActionHandler {
    private static final Set<String> ACTIONS =
            Set.of("growth.package", "growth.purchase", "growth.redeem", "growth.revoke-package");

    private final ServicePackageRepository packages;
    private final PackagePurchaseRepository purchases;
    private final PackageRedemptionRepository redemptions;
    private final PaymentRepository payments;
    private final RefundRepository refunds;
    private final AppointmentRepository appointments;
    private final AppointmentItemRepository items;
    private final BarberServiceRepository services;
    private final CustomerRepository customers;
    private final AppointmentService appointmentService;
    private final FinanceService finance;
    private final SettingsService settings;
    private final Audit audit;
    private final Clock clock;

    public PackageService(
            ServicePackageRepository packages,
            PackagePurchaseRepository purchases,
            PackageRedemptionRepository redemptions,
            PaymentRepository payments,
            RefundRepository refunds,
            AppointmentRepository appointments,
            AppointmentItemRepository items,
            BarberServiceRepository services,
            CustomerRepository customers,
            AppointmentService appointmentService,
            FinanceService finance,
            SettingsService settings,
            Audit audit,
            Clock clock) {
        this.packages = packages;
        this.purchases = purchases;
        this.redemptions = redemptions;
        this.payments = payments;
        this.refunds = refunds;
        this.appointments = appointments;
        this.items = items;
        this.services = services;
        this.customers = customers;
        this.appointmentService = appointmentService;
        this.finance = finance;
        this.settings = settings;
        this.audit = audit;
        this.clock = clock;
    }

    @Override
    public Set<String> actions() {
        return ACTIONS;
    }

    @Override
    public Map<String, Object> handle(String action, Payload p, String actor) {
        return switch (action) {
            case "growth.package" -> savePackage(p, actor);
            case "growth.purchase" -> purchase(p, actor);
            case "growth.redeem" -> redeem(p, actor);
            case "growth.revoke-package" -> revoke(p, actor);
            default -> throw DomainException.notFound("Ação não encontrada.");
        };
    }

    private Map<String, Object> savePackage(Payload p, String actor) {
        String id = p.has("id") ? p.str("id", 1, 100) : Hashing.newId();
        String serviceId = p.str("serviceId", 1, 100);
        services.findById(serviceId).orElseThrow(() -> DomainException.notFound("Serviço não encontrado."));
        ServicePackage pkg = packages.findById(id).orElseGet(() -> {
            ServicePackage n = new ServicePackage();
            n.setId(id);
            return n;
        });
        pkg.setName(p.str("name", 2, 100));
        pkg.setServiceId(serviceId);
        pkg.setCredits(p.integer("credits", 1, 100));
        pkg.setPrice(p.integer("price", 1, 10_000_000));
        pkg.setValidityDays(p.integer("validityDays", 1, 730));
        pkg.setActive(p.bool("active"));
        packages.save(pkg);
        audit.record("package.saved", id, actor);
        return Rows.ok();
    }

    private Map<String, Object> purchase(Payload p, String actor) {
        String packageId = p.str("packageId", 1, 100);
        String customerId = p.str("customerId", 1, 100);
        PaymentMethod method = p.enumValue("method", PaymentMethod::fromValue);
        String key = p.str("key", 16, 100);
        Optional<PackagePurchase> old = purchases.findByIdempotencyKey(key);
        if (old.isPresent()) {
            if (!old.get().getPackageId().equals(packageId) || !old.get().getCustomerId().equals(customerId)) {
                throw DomainException.conflict("Requisição já utilizada.");
            }
            return Rows.of("ok", true, "id", old.get().getId());
        }
        ServicePackage pkg = packages.findByIdAndActiveTrue(packageId).orElseThrow(() -> new DomainException("Pacote indisponível."));
        customers.findById(customerId).orElseThrow(() -> DomainException.notFound("Cliente não encontrado."));
        finance.openFinancialDay(settings.today());
        Instant now = clock.instant();
        PackagePurchase pp = new PackagePurchase();
        pp.setId(Hashing.newId());
        pp.setPackageId(packageId);
        pp.setCustomerId(customerId);
        pp.setName(pkg.getName());
        pp.setServiceId(pkg.getServiceId());
        pp.setCredits(pkg.getCredits());
        pp.setAmount(pkg.getPrice());
        pp.setExpiresAt(now.plus(Duration.ofDays(pkg.getValidityDays())));
        pp.setCreatedAt(now);
        pp.setIdempotencyKey(key);
        pp.setUserId(actor);
        purchases.save(pp);
        Payment pay = new Payment();
        pay.setId(Hashing.newId());
        pay.setPackagePurchaseId(pp.getId());
        pay.setAmount(pkg.getPrice());
        pay.setMethod(method);
        pay.setReceivedAt(now);
        pay.setUserId(actor);
        pay.setIdempotencyKey(key);
        payments.save(pay);
        audit.record("package.purchased", pp.getId(), actor, Map.of("amount", pkg.getPrice()));
        return Rows.of("ok", true, "id", pp.getId());
    }

    /** Usa um crédito em um serviço de atendimento concluído do mesmo cliente (abate o valor devido). */
    private Map<String, Object> redeem(Payload p, String actor) {
        String purchaseId = p.str("purchaseId", 1, 100);
        String appointmentId = p.str("appointmentId", 1, 100);
        Instant now = clock.instant();
        PackagePurchase purchase = purchases.findById(purchaseId)
                .filter(x -> x.getRevokedAt() == null && x.getExpiresAt().isAfter(now))
                .orElse(null);
        Appointment a = appointments.findById(appointmentId).orElse(null);
        if (purchase == null || a == null || !purchase.getCustomerId().equals(a.getCustomerId())
                || a.getStatus() != AppointmentStatus.COMPLETED) {
            throw new DomainException("Escolha um atendimento concluído deste cliente e um pacote válido.");
        }
        AppointmentItem item = items.findByAppointmentId(a.getId()).stream()
                .filter(i -> i.getServiceId().equals(purchase.getServiceId()) && !redemptions.existsByAppointmentItemId(i.getId()))
                .findFirst()
                .orElseThrow(() -> new DomainException("Este atendimento não tem serviço elegível disponível."));
        if (redemptions.countByPurchaseId(purchase.getId()) >= purchase.getCredits()) {
            throw new DomainException("Este pacote não tem créditos disponíveis.");
        }
        int paid = ((Number) appointmentService.rows(List.of(a)).get(0).get("paid")).intValue();
        if (FinanceMath.remaining(a.getTotal(), a.getDiscount(), paid) < item.getPrice()) {
            throw new DomainException("O serviço já está pago ou recebeu desconto. Revise o recebimento antes de usar o pacote.");
        }
        PackageRedemption r = new PackageRedemption();
        r.setId(Hashing.newId());
        r.setPurchaseId(purchase.getId());
        r.setAppointmentId(a.getId());
        r.setAppointmentItemId(item.getId());
        r.setAmount(item.getPrice());
        r.setUserId(actor);
        r.setCreatedAt(now);
        redemptions.save(r);
        audit.record("package.redeemed", purchase.getId(), actor, Map.of("appointmentId", a.getId()));
        return Rows.ok();
    }

    /** Revoga um pacote sem uso e devolve o valor pago (registrado como estorno no caixa do dia). */
    private Map<String, Object> revoke(Payload p, String actor) {
        String purchaseId = p.str("purchaseId", 1, 100);
        String reason = p.str("reason", 3, 300);
        String key = p.str("key", 16, 100);
        PackagePurchase pkg = purchases.findById(purchaseId).orElseThrow(() -> DomainException.notFound("Pacote não encontrado."));
        if (pkg.getRevokedAt() != null) {
            return Rows.ok();
        }
        if (redemptions.countByPurchaseId(pkg.getId()) > 0) {
            throw new DomainException(
                    "Pacotes já utilizados exigem conciliação assistida; a devolução automática só aceita pacotes sem uso.");
        }
        Payment pay = payments.findByPackagePurchaseId(pkg.getId())
                .orElseThrow(() -> DomainException.notFound("Pagamento do pacote não encontrado."));
        finance.openFinancialDay(settings.today());
        Instant now = clock.instant();
        pkg.setRevokedAt(now);
        purchases.save(pkg);
        Refund r = new Refund();
        r.setId(Hashing.newId());
        r.setPaymentId(pay.getId());
        r.setAmount(pay.getAmount());
        r.setReason(reason);
        r.setCreatedAt(now);
        r.setUserId(actor);
        r.setIdempotencyKey(key);
        refunds.save(r);
        audit.record("package.revoked", pkg.getId(), actor);
        return Rows.ok();
    }

    // ---- consultas ----

    @Transactional
    public List<Map<String, Object>> packageRows() {
        Map<String, String> serviceName = new HashMap<>();
        services.findAll().forEach(s -> serviceName.put(s.getId(), s.getName()));
        List<Map<String, Object>> out = new ArrayList<>();
        for (ServicePackage x : packages.findAllByOrderByNameAsc()) {
            out.add(RowMapper.servicePackage(x, serviceName.get(x.getServiceId())));
        }
        return out;
    }

    /** Últimas 100 compras com cliente, serviço, créditos usados e pagamento. */
    @Transactional
    public List<Map<String, Object>> purchaseRows() {
        Map<String, String> serviceName = new HashMap<>();
        services.findAll().forEach(s -> serviceName.put(s.getId(), s.getName()));
        List<PackagePurchase> list = purchases.findTop100ByOrderByCreatedAtDesc();
        Map<String, Long> used = new HashMap<>();
        if (!list.isEmpty()) {
            for (PackageRedemption r : redemptions.findByPurchaseIdIn(list.stream().map(PackagePurchase::getId).toList())) {
                used.merge(r.getPurchaseId(), 1L, Long::sum);
            }
        }
        List<Map<String, Object>> out = new ArrayList<>();
        for (PackagePurchase pp : list) {
            String customerName = customers.findById(pp.getCustomerId()).map(c -> c.getName()).orElse("");
            Optional<Payment> pay = payments.findByPackagePurchaseId(pp.getId());
            Map<String, Object> row = new java.util.LinkedHashMap<>();
            row.put("id", pp.getId());
            row.put("package_id", pp.getPackageId());
            row.put("customer_id", pp.getCustomerId());
            row.put("customer_name", customerName);
            row.put("name", pp.getName());
            row.put("service_id", pp.getServiceId());
            row.put("service_name", serviceName.get(pp.getServiceId()));
            row.put("credits", pp.getCredits());
            row.put("amount", pp.getAmount());
            row.put("used", used.getOrDefault(pp.getId(), 0L).intValue());
            row.put("expires_at", Rows.iso(pp.getExpiresAt()));
            row.put("revoked_at", Rows.iso(pp.getRevokedAt()));
            row.put("created_at", Rows.iso(pp.getCreatedAt()));
            row.put("payment_id", pay.map(Payment::getId).orElse(null));
            out.add(row);
        }
        return out;
    }
}
