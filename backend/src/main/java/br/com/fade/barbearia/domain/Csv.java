package br.com.fade.barbearia.domain;

import java.util.List;

/**
 * CSV com ponto e vírgula (padrão do Excel em pt-BR, onde a vírgula é o separador decimal),
 * aspas conforme RFC 4180 e proteção contra injeção de fórmulas em planilhas.
 */
public final class Csv {
    private Csv() {
    }

    public static String cell(Object value) {
        String text = value == null ? "" : String.valueOf(value);
        boolean plainNumber = text.matches("-?\\d+([.,]\\d+)?");
        if (!plainNumber && !text.isEmpty() && "=+-@\t\r".indexOf(text.charAt(0)) >= 0) {
            text = "'" + text;
        }
        if (text.contains(";") || text.contains("\"") || text.contains("\n") || text.contains("\r")) {
            text = "\"" + text.replace("\"", "\"\"") + "\"";
        }
        return text;
    }

    public static String row(List<?> cells) {
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < cells.size(); i++) {
            if (i > 0) {
                sb.append(';');
            }
            sb.append(cell(cells.get(i)));
        }
        return sb.append("\r\n").toString();
    }

    /** Centavos → "45,00" (sem símbolo, pronto para planilhas pt-BR). */
    public static String cents(long cents) {
        String sign = cents < 0 ? "-" : "";
        long abs = Math.abs(cents);
        return sign + (abs / 100) + "," + String.format("%02d", abs % 100);
    }
}
