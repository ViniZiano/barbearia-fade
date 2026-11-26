package br.com.fade.barbearia.domain;

import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import javax.imageio.ImageIO;

/**
 * Desenha um QR Code a partir da matriz de módulos ({@code modules[linha][coluna]}, {@code true} = escuro).
 * A matriz vem do ZXing; aqui só há desenho, sem dependências externas, para o link público de agendamento.
 */
public final class QrImages {
    private QrImages() {
    }

    private static void check(boolean[][] modules, int border) {
        if (modules == null || modules.length == 0 || modules[0].length != modules.length) {
            throw new IllegalArgumentException("Matriz de QR Code inválida.");
        }
        if (border < 0) {
            throw new IllegalArgumentException("Margem inválida.");
        }
    }

    /** SVG com fundo branco e módulos pretos, agrupados em sequências horizontais para ficar compacto. */
    public static String svg(boolean[][] modules, int border) {
        check(modules, border);
        int n = modules.length;
        int size = n + border * 2;
        StringBuilder path = new StringBuilder();
        for (int y = 0; y < n; y++) {
            int x = 0;
            while (x < n) {
                if (!modules[y][x]) {
                    x++;
                    continue;
                }
                int start = x;
                while (x < n && modules[y][x]) {
                    x++;
                }
                path.append('M').append(start + border).append(' ').append(y + border)
                        .append('h').append(x - start).append("v1h-").append(x - start).append('z');
            }
        }
        return "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 " + size + ' ' + size
                + "\" shape-rendering=\"crispEdges\" role=\"img\" aria-label=\"QR Code do link de agendamento\">"
                + "<rect width=\"" + size + "\" height=\"" + size + "\" fill=\"#fff\"/>"
                + "<path d=\"" + path + "\" fill=\"#000\"/></svg>";
    }

    /** PNG em preto e branco; cada módulo vira {@code scale}×{@code scale} pixels. */
    public static byte[] png(boolean[][] modules, int scale, int border) throws IOException {
        check(modules, border);
        if (scale < 1 || scale > 64) {
            throw new IllegalArgumentException("Escala inválida.");
        }
        int n = modules.length;
        int pixels = (n + border * 2) * scale;
        BufferedImage image = new BufferedImage(pixels, pixels, BufferedImage.TYPE_BYTE_BINARY);
        for (int y = 0; y < pixels; y++) {
            for (int x = 0; x < pixels; x++) {
                int mx = x / scale - border;
                int my = y / scale - border;
                boolean dark = mx >= 0 && my >= 0 && mx < n && my < n && modules[my][mx];
                image.setRGB(x, y, dark ? 0xFF000000 : 0xFFFFFFFF);
            }
        }
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }
}
