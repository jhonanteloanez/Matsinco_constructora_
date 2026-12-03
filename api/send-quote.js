import nodemailer from "nodemailer";

const recipients = ["gerencia@matsincosrl.com", "proyectos@matsincosrl.com"];
const maxBriefLength = 16000;

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método no permitido." });
  }

  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASSWORD, SMTP_FROM } = process.env;
  if (!SMTP_HOST || !SMTP_PORT || !SMTP_USER || !SMTP_PASSWORD || !SMTP_FROM) {
    return response.status(503).json({ error: "El correo de Matsinco aún no está configurado." });
  }

  const { brief, name, phone } = request.body || {};
  if (
    typeof brief !== "string" ||
    !brief.trim() ||
    brief.length > maxBriefLength ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 80 ||
    typeof phone !== "string" ||
    phone.length > 40 ||
    !/^[+\d\s().-]{7,40}$/.test(phone)
  ) {
    return response.status(400).json({ error: "Revisa los datos de la solicitud e inténtalo nuevamente." });
  }

  try {
    const port = Number(SMTP_PORT);
    if (![465, 587, 2525].includes(port)) {
      return response.status(503).json({ error: "El puerto SMTP configurado no es válido." });
    }
    const transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      auth: { user: SMTP_USER, pass: SMTP_PASSWORD },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });

    await transporter.sendMail({
      from: SMTP_FROM,
      to: recipients,
      subject: "Nueva solicitud de cotización web · Matsinco",
      text: brief.trim(),
      headers: { "X-Entity-Ref-ID": crypto.randomUUID() },
    });

    return response.status(200).json({ ok: true });
  } catch (error) {
    console.error("Falló el envío de una solicitud Matsinco:", error?.message || "error desconocido");
    return response.status(502).json({ error: "No se pudo enviar ahora. Inténtalo nuevamente en unos minutos." });
  }
}
