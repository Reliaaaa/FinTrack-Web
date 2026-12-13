package app.fintrack.nativebeta;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.zip.ZipEntry;
import java.util.zip.ZipOutputStream;

final class ReportWorkbook {
    private static final String SHEET = "http://schemas.openxmlformats.org/spreadsheetml/2006/main";
    private static final String REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    private static final String PACKAGE = "http://schemas.openxmlformats.org/package/2006/relationships";

    private ReportWorkbook() {}

    static void write(OutputStream target, List<Object[]> rows) throws IOException {
        try (ZipOutputStream zip = new ZipOutputStream(target)) {
            part(zip, "[Content_Types].xml", "<Types xmlns=\"http://schemas.openxmlformats.org/package/2006/content-types\">"
                + "<Default Extension=\"rels\" ContentType=\"application/vnd.openxmlformats-package.relationships+xml\"/>"
                + "<Default Extension=\"xml\" ContentType=\"application/xml\"/>"
                + "<Override PartName=\"/xl/workbook.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml\"/>"
                + "<Override PartName=\"/xl/worksheets/sheet1.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>"
                + "</Types>");
            part(zip, "_rels/.rels", relationship("officeDocument", "xl/workbook.xml"));
            part(zip, "xl/workbook.xml", "<workbook xmlns=\"" + SHEET + "\" xmlns:r=\"" + REL
                + "\"><sheets><sheet name=\"Transaksi\" sheetId=\"1\" r:id=\"rId1\"/></sheets></workbook>");
            part(zip, "xl/_rels/workbook.xml.rels", relationship("worksheet", "worksheets/sheet1.xml"));
            zip.putNextEntry(new ZipEntry("xl/worksheets/sheet1.xml"));
            writeText(zip, "<worksheet xmlns=\"" + SHEET + "\"><sheetData>");
            for (Object[] row : rows) {
                StringBuilder xml = new StringBuilder("<row>");
                for (Object cell : row) {
                    if (cell instanceof Number) xml.append("<c><v>").append(cell).append("</v></c>");
                    else xml.append("<c t=\"inlineStr\"><is><t xml:space=\"preserve\">")
                        .append(escape(String.valueOf(cell))).append("</t></is></c>");
                }
                writeText(zip, xml.append("</row>").toString());
            }
            writeText(zip, "</sheetData></worksheet>");
            zip.closeEntry();
        }
    }

    private static String escape(String value) {
        return value.replaceAll("[\\p{Cntrl}&&[^\\t\\r\\n]]", "").replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");
    }

    private static String relationship(String type, String path) {
        return "<Relationships xmlns=\"" + PACKAGE + "\"><Relationship Id=\"rId1\" Type=\"" + REL + "/" + type
            + "\" Target=\"" + path + "\"/></Relationships>";
    }

    private static void part(ZipOutputStream output, String name, String xml) throws IOException {
        output.putNextEntry(new ZipEntry(name));
        writeText(output, xml);
        output.closeEntry();
    }

    private static void writeText(ZipOutputStream output, String xml) throws IOException {
        output.write(xml.getBytes(StandardCharsets.UTF_8));
    }
}
