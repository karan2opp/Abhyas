import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { z } from "zod";
import { zodResponseFormat } from "openai/helpers/zod";
import { env } from "../../env.js";
import { withAiRetry } from "../../common/agent/ai_retry.js";
import { getClientForModel } from "../../common/agent/openai.client.js";
import { extractPdf, PdfTooLongError } from "../../common/pdf/pdf_python_bridge.js";
import { ApiError } from "../../common/utils/ApiError.js";
import { getSyllabusReaderSystemPrompt } from "../../prompts/syllabus_reader.prompt.js";
import { MAX_SYLLABUS_CHARS } from "./dto/classroom_syllabus.dto.js";

const MAX_PDF_PAGES = 20;
// Less text than this in a whole PDF means its pages are pictures (a scan or photos).
const MIN_TEXT_CHARS = 50;

const SyllabusZodSchema = z.object({
    title: z.string(),
    units: z.array(z.object({ name: z.string(), topics: z.array(z.string()) })),
});

/** The text of a syllabus PDF. Anything wrong with the file is reported in words the teacher can act on. */
export async function readSyllabusPdf(pdf: Buffer): Promise<string> {
    const workDir = await fs.mkdtemp(path.join(os.tmpdir(), "syllabus-"));
    try {
        const pdfPath = path.join(workDir, "input.pdf");
        await fs.writeFile(pdfPath, pdf);
        const { pages } = await extractPdf(pdfPath, path.join(workDir, "out"), MAX_PDF_PAGES);
        const text = pages.map((page) => page.text.trim()).join("\n\n").trim();
        if (text.length < MIN_TEXT_CHARS) throw ApiError.badRequest("This PDF is a scan or photo, so its text can't be read. Paste the syllabus as text instead.");
        if (text.length > MAX_SYLLABUS_CHARS) throw ApiError.badRequest("This PDF has too much text for a syllabus. Upload only the syllabus pages.");
        return text;
    } catch (err) {
        if (err instanceof ApiError) throw err;
        if (err instanceof PdfTooLongError) throw ApiError.badRequest(`This PDF has ${err.pageCount} pages. Upload only the syllabus, up to ${MAX_PDF_PAGES} pages.`);
        console.error("[syllabus] could not read the PDF:", err);
        throw ApiError.badRequest("This PDF could not be read. Check that it opens without a password, or paste the syllabus as text.");
    } finally {
        await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
}

const tidy = (value: string) => value.trim().replace(/\s+/g, " ");

/** Turns a syllabus's text into modules (the document's units) and topics with one model call. A draft for the teacher to check, never saved here. */
export async function extractSyllabusModules(text: string): Promise<{ title: string; modules: { name: string; topics: { name: string }[] }[] }> {
    const client = await getClientForModel(env.GENERATION_MODEL, "syllabus");
    const parsed = await withAiRetry("syllabus", async () => {
        const response = await client.chat.completions.create({
            model: env.GENERATION_MODEL,
            messages: [
                { role: "system", content: getSyllabusReaderSystemPrompt() },
                { role: "user", content: text },
            ],
            response_format: zodResponseFormat(SyllabusZodSchema, "syllabus"),
        }, { maxRetries: 0 });
        return SyllabusZodSchema.parse(JSON.parse(response.choices[0]?.message.content || "{}"));
    });

    const modules = parsed.units
        .map((unit) => ({ name: tidy(unit.name), topics: [...new Set(unit.topics.map(tidy).filter(Boolean))].map((name) => ({ name })) }))
        .filter((module) => module.name);
    if (modules.length === 0) throw ApiError.badRequest("No modules or topics were found. Check that this is the syllabus.");
    return { title: tidy(parsed.title), modules };
}
