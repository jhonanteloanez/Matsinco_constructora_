import { Resend } from "resend";

const defaultFrom = "Matsinco Cotizaciones <cotizaciones@matsincosrl.com>";
const defaultRecipients = ["gerencia@matsincosrl.com", "proyectos@matsincosrl.com"];
const maxBriefLength = 16000;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function resolveRecipients(rawRecipients) {
  if (typeof rawRecipients !== "string") return defaultRecipients;
  const parsed = rawRecipients
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
  return parsed.length ? parsed : defaultRecipients;
}

function getResendFailureMessage(error) {
  const statusCode = Number(error?.statusCode);
  const name = String(error?.name || "").toLowerCase();

  if (statusCode === 401 || name === "missing_api_key" || name === "invalid_api_key") {
    return "Resend rechazó la autenticación. Revisa en Vercel que RESEND_API_KEY sea válida y esté vigente.";
  }
  if (statusCode === 403 || name === "validation_error") {
    return "Resend rechazó el remitente o los destinatarios. Verifica que el dominio de RESEND_FROM_EMAIL esté verificado en Resend.";
  }
  if (statusCode === 429 || name === "rate_limit_exceeded") {
    return "Se alcanzó temporalmente el límite de envíos de correo. Inténtalo nuevamente en unos instantes.";
  }
  return "El servicio de correo rechazó la solicitud. Revisa el registro de ejecución en Vercel o la configuración en Resend.";
}

export default async function handler(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") {
    response.setHeader("Allow", "POST");
    return response.status(405).json({ error: "Método no permitido." });
  }

  const { RESEND_API_KEY, RESEND_FROM_EMAIL, QUOTE_RECIPIENT_EMAIL } = process.env;
  if (!RESEND_API_KEY) {
    return response.status(503).json({ error: "El correo de Matsinco aún no está configurado." });
  }

  const { brief, name, phone, email } = request.body || {};
  const hasEmailField = email !== undefined && email !== null;
  const trimmedEmail = typeof email === "string" ? email.trim() : "";
  if (
    typeof brief !== "string" ||
    !brief.trim() ||
    brief.length > maxBriefLength ||
    typeof name !== "string" ||
    !name.trim() ||
    name.length > 80 ||
    typeof phone !== "string" ||
    phone.length > 40 ||
    !/^[+\d\s().-]{7,40}$/.test(phone) ||
    (hasEmailField && typeof email !== "string") ||
    (trimmedEmail && (trimmedEmail.length > 254 || !emailPattern.test(trimmedEmail)))
  ) {
    return response.status(400).json({ error: "Revisa los datos de la solicitud e inténtalo nuevamente." });
  }

  try {
    const resend = new Resend(RESEND_API_KEY);
    const from = RESEND_FROM_EMAIL?.trim() || defaultFrom;
    const to = resolveRecipients(QUOTE_RECIPIENT_EMAIL);

    const payload = {
      from,
      to,
      subject: "Nueva solicitud de cotización web · Matsinco",
      text: brief.trim(),
      headers: { "X-Entity-Ref-ID": crypto.randomUUID() },
    };

    if (trimmedEmail) {
      payload.replyTo = trimmedEmail;
    }

    const { error } = await resend.emails.send(payload);
    if (error) {
      console.error("Falló el envío de una solicitud Matsinco con Resend:", JSON.stringify({
        name: error?.name || "UNKNOWN",
        statusCode: error?.statusCode || null,
        message: error?.message || "error desconocido",
      }));
      return response.status(502).json({ error: getResendFailureMessage(error) });
    }

    return response.status(200).json({ ok: true });
  } catch (error) {
    console.error("Falló el envío de una solicitud Matsinco con Resend:", JSON.stringify({
      name: error?.name || "UNKNOWN",
      statusCode: error?.statusCode || null,
      message: error?.message || "error desconocido",
    }));
    return response.status(502).json({ error: getResendFailureMessage(error) });
  }
}
