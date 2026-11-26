package br.com.fade.barbearia.web;

import br.com.fade.barbearia.security.Auth;
import br.com.fade.barbearia.service.PublicLinkService;
import jakarta.servlet.http.HttpServletRequest;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import org.springframework.http.CacheControl;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Compartilhamento: link público (admin) e QR Code do link (público, pode ir em cartaz ou cartão). */
@RestController
@RequestMapping("/api/share")
public class ShareController {
    private final PublicLinkService links;

    public ShareController(PublicLinkService links) {
        this.links = links;
    }

    @GetMapping("/link")
    public Map<String, Object> link(HttpServletRequest request) {
        Auth.requireAdmin(request);
        return Rows.of("url", links.link(), "qr_png", "/api/share/qr.png", "qr_svg", "/api/share/qr.svg");
    }

    @GetMapping(value = "/qr.svg", produces = "image/svg+xml")
    public ResponseEntity<String> svg() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePublic())
                .contentType(MediaType.parseMediaType("image/svg+xml"))
                .body(links.svg());
    }

    @GetMapping(value = "/qr.png", produces = MediaType.IMAGE_PNG_VALUE)
    public ResponseEntity<byte[]> png() {
        return ResponseEntity.ok()
                .cacheControl(CacheControl.maxAge(1, TimeUnit.HOURS).cachePublic())
                .contentType(MediaType.IMAGE_PNG)
                .body(links.png());
    }
}
