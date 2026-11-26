package br.com.fade.barbearia.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import br.com.fade.barbearia.domain.ReportMath.CategoryAmount;
import br.com.fade.barbearia.domain.ReportMath.Completed;
import br.com.fade.barbearia.domain.ReportMath.SoldItem;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;

class ReportsAndTextTest {
    private static final ZoneId RECIFE = ZoneId.of("America/Recife");

    @Test
    void topServicesOrdersByCountThenRevenue() {
        List<SoldItem> items = List.of(
                new SoldItem("barba", "Barba", "Barba", 3000),
                new SoldItem("corte", "Corte", "Corte", 5000),
                new SoldItem("corte", "Corte", "Corte", 5000),
                new SoldItem("sobrancelha", "Sobrancelha", "Outros", 1500),
                new SoldItem("barba", "Barba", "Barba", 3000));
        var top = ReportMath.topServices(items, 10);
        assertEquals("corte", top.get(0).serviceId());
        assertEquals(2, top.get(0).count());
        assertEquals(10000, top.get(0).revenue());
        assertEquals("barba", top.get(1).serviceId());
        assertEquals(6000, top.get(1).revenue());
        assertEquals("sobrancelha", top.get(2).serviceId());
        assertEquals(1, ReportMath.topServices(items, 1).size());
    }

    @Test
    void performanceSumsReceivedAndEstimatesCommission() {
        var rows = List.of(
                new Completed("ph", 1, 5000, 0, 5000), // 50,00 a 50% = 25,00
                new Completed("ph", 1, 3000, 1000, 5000), // 40,00 a 50% = 20,00
                new Completed("ana", 0, 0, 0, 3000));
        var perf = ReportMath.byProfessional(rows);
        assertEquals("ph", perf.get(0).professionalId());
        assertEquals(2, perf.get(0).completed());
        assertEquals(9000, perf.get(0).received());
        assertEquals(4500, perf.get(0).commission());
        assertEquals(4500, perf.get(0).averageTicket());
        assertEquals(0, perf.get(1).commission());
    }

    @Test
    void expensesAreGroupedAndSeriesCoversEveryDay() {
        var cat = ReportMath.byCategory(List.of(
                new CategoryAmount("Aluguel", 100000),
                new CategoryAmount("Produtos", 20000),
                new CategoryAmount("Produtos", 15000)));
        assertEquals("Aluguel", cat.get(0).category());
        assertEquals(35000, cat.get(1).amount());

        LocalDate from = LocalDate.of(2026, 11, 1);
        var series = ReportMath.dailySeries(
                from, from.plusDays(2), Map.of(from, 5000L), Map.of(from.plusDays(1), 1000L), Map.of(from, 2));
        assertEquals(3, series.size());
        assertEquals(5000, series.get(0).received());
        assertEquals(2, series.get(0).completed());
        assertEquals(1000, series.get(1).returned());
        assertEquals(0, series.get(2).received());
    }

    @Test
    void notificationTextMatchesTheSite() {
        Instant now = Instant.parse("2026-11-21T15:00:00Z"); // 12:00 em Recife
        Instant tomorrow = Instant.parse("2026-11-22T17:00:00Z"); // 14:00
        Instant later = Instant.parse("2026-12-03T13:00:00Z"); // 10:00
        assertEquals("amanhã às 14:00", NotificationText.when(tomorrow, RECIFE, now));
        assertEquals("hoje às 12:00", NotificationText.when(now, RECIFE, now));
        assertEquals("3 de dezembro às 10:00", NotificationText.when(later, RECIFE, now));
        assertEquals(
                "Davi reservou Corte + Barba para amanhã às 14:00.",
                NotificationText.describe("booking_created", "Davi", List.of("Corte", "Barba"), tomorrow, null, false, RECIFE, now));
        assertEquals(
                "Davi cancelou Corte de amanhã às 14:00. Horário liberado.",
                NotificationText.describe("booking_cancelled", "Davi", List.of("Corte"), tomorrow, null, true, RECIFE, now));
        assertEquals(
                "Davi: Corte mudou de hoje às 12:00 para amanhã às 14:00.",
                NotificationText.describe("booking_rescheduled", "Davi", List.of("Corte"), tomorrow, now, false, RECIFE, now));
        assertEquals("Agendamento cancelado", NotificationText.title("booking_cancelled"));
    }

    @Test
    void qrImagesDrawTheModules() throws Exception {
        boolean[][] m = new boolean[21][21];
        for (int i = 0; i < 21; i++) {
            m[i][i] = true; // diagonal
        }
        String svg = QrImages.svg(m, 4);
        assertTrue(svg.startsWith("<svg"));
        assertTrue(svg.contains("viewBox=\"0 0 29 29\""));
        assertTrue(svg.contains("M4 4h1v1h-1z"));

        byte[] png = QrImages.png(m, 4, 2);
        BufferedImage img = ImageIO.read(new ByteArrayInputStream(png));
        assertEquals(25 * 4, img.getWidth());
        // módulo (0,0) fica em (2*4 .. ) e é escuro; a margem é branca
        assertEquals(0xFF000000, img.getRGB(2 * 4 + 1, 2 * 4 + 1));
        assertEquals(0xFFFFFFFF, img.getRGB(1, 1));
        assertEquals(0xFFFFFFFF, img.getRGB(2 * 4 + 1 + 4, 2 * 4 + 1)); // módulo (1,0) é claro
    }
}
