package br.com.fade.barbearia.config;

import br.com.fade.barbearia.service.BootstrapService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.stereotype.Component;

/** Cria os dados mínimos na inicialização. */
@Component
public class BootstrapRunner implements ApplicationRunner {
    private static final Logger LOG = LoggerFactory.getLogger(BootstrapRunner.class);
    private final BootstrapService bootstrap;

    public BootstrapRunner(BootstrapService bootstrap) {
        this.bootstrap = bootstrap;
    }

    @Override
    public void run(ApplicationArguments args) {
        bootstrap.ensureDefaults();
        LOG.info("Barbearia API pronta.");
    }
}
