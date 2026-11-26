package br.com.fade.barbearia.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Rotina interna que processa lembretes e lista de espera a cada minuto. Alternativa ao {@code POST /api/cron}
 * externo; só roda se houver automação ativa (o custo é uma consulta quando tudo está desligado).
 */
@Component
public class AutomationScheduler {
    private static final Logger LOG = LoggerFactory.getLogger(AutomationScheduler.class);
    private final AutomationService automation;
    private final SettingsService settings;
    private final br.com.fade.barbearia.config.AppProperties props;

    public AutomationScheduler(AutomationService automation, SettingsService settings, br.com.fade.barbearia.config.AppProperties props) {
        this.automation = automation;
        this.settings = settings;
        this.props = props;
    }

    @Scheduled(fixedDelay = 60_000, initialDelay = 30_000)
    public void tick() {
        if (!props.schedulerEnabled()) {
            return;
        }
        try {
            var config = settings.automation();
            if (config.isReminders() || config.isWaitlist()) {
                automation.run();
            }
        } catch (RuntimeException e) {
            LOG.warn("Rotina de automações falhou: {}", e.getClass().getSimpleName());
        }
    }
}
