package br.com.fade.barbearia.service;

import br.com.fade.barbearia.config.AppProperties;
import br.com.fade.barbearia.domain.DomainException;
import br.com.fade.barbearia.domain.QrImages;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.EncodeHintType;
import com.google.zxing.WriterException;
import com.google.zxing.common.BitMatrix;
import com.google.zxing.qrcode.QRCodeWriter;
import java.io.IOException;
import java.util.EnumMap;
import java.util.Map;
import org.springframework.stereotype.Service;

/** Link público de agendamento ({@code <APP_URL>/agendar}) e seu QR Code (SVG ou PNG), para divulgar a barbearia. */
@Service
public class PublicLinkService {
    private static final int BORDER = 4;

    private final AppProperties props;

    public PublicLinkService(AppProperties props) {
        this.props = props;
    }

    public String link() {
        return props.bookingUrl();
    }

    private boolean[][] modules() {
        try {
            Map<EncodeHintType, Object> hints = new EnumMap<>(EncodeHintType.class);
            hints.put(EncodeHintType.MARGIN, 0);
            hints.put(EncodeHintType.CHARACTER_SET, "UTF-8");
            BitMatrix m = new QRCodeWriter().encode(link(), BarcodeFormat.QR_CODE, 0, 0, hints);
            boolean[][] out = new boolean[m.getHeight()][m.getWidth()];
            for (int y = 0; y < m.getHeight(); y++) {
                for (int x = 0; x < m.getWidth(); x++) {
                    out[y][x] = m.get(x, y);
                }
            }
            return out;
        } catch (WriterException e) {
            throw new DomainException("Não foi possível gerar o QR Code.", 500);
        }
    }

    public String svg() {
        return QrImages.svg(modules(), BORDER);
    }

    public byte[] png() {
        try {
            return QrImages.png(modules(), 10, BORDER);
        } catch (IOException e) {
            throw new DomainException("Não foi possível gerar o QR Code.", 500);
        }
    }
}
