import { checkWhatsApp24hWindow } from "@/lib/domain/rules";

export type WhatsAppMode = "click_to_chat" | "cloud_api";

export function getWhatsAppConfig(): {
  mode: WhatsAppMode;
  businessNumber: string;
  cloudReady: boolean;
} {
  return {mode:"click_to_chat", businessNumber:"",cloudReady:false};
}
export function buildClickToChatUrl(phone:string|null|undefined,text:string) {
  return phone ? "data:text/plain;charset=utf-8,"+encodeURIComponent(text) : "";
}

export interface WhatsAppSendResult {
  deliveryStatus: "sent" | "preview_only" | "template_required";
  whatsappUrl: string;
  whatsappMode: "freeform_session" | "approved_template_only";
  providerMessageId?: string;
  note: string;
}

/**
 * Creates a local downloadable note. No network transport is enabled.
 * Always enforces the 24-hour customer service window (approved template outside 24h).
 */
export async function sendWhatsAppMessage(params: {
  phone: string;
  text: string;
  templateName?: string;
  lastInboundAt: Date | null;
}): Promise<WhatsAppSendResult> {
  const cfg = getWhatsAppConfig();
  const win = checkWhatsApp24hWindow(params.lastInboundAt);
  const whatsappUrl = buildClickToChatUrl(params.phone, params.text);

  if (cfg.mode !== "cloud_api" || !cfg.cloudReady) {
    return {
      deliveryStatus: win.within24h ? "preview_only" : "template_required",
      whatsappUrl,
      whatsappMode: win.mode,
      note: win.within24h
        ? "Local preview within the 24-hour window."
        : "Local preview. Outside the 24-hour window an approved template is required.",
    };
  }

  throw Error("Cloud messaging disabled");
}
