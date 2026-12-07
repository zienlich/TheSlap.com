export type UploadedMedia = {
  objectKey: string;
  purpose: "avatar" | "post" | "message";
  mediaType: "image" | "video";
  mimeType: string;
  byteSize: number;
  url: string;
};

function csrfCookie() {
  const entry = document.cookie.split(";").map(part => part.trim()).find(part => part.startsWith("theslap_csrf="));
  if (!entry) return "";
  try { return decodeURIComponent(entry.slice("theslap_csrf=".length)); } catch { return ""; }
}

export async function uploadMedia(file: File, purpose: "avatar" | "post" | "message"): Promise<UploadedMedia> {
  const response = await fetch("/api/media/upload", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/octet-stream",
      "X-Media-Purpose": purpose,
      "X-Media-Type": file.type,
      "X-CSRF-Token": csrfCookie(),
    },
    body: file,
  });
  const result = await response.json().catch(() => ({})) as Partial<UploadedMedia> & { error?: string };
  if (!response.ok) throw new Error(result.error || "Não foi possível enviar o arquivo.");
  if (!result.objectKey || !result.url || !result.mediaType || !result.mimeType || !result.byteSize) throw new Error("O servidor retornou um resultado de upload inválido.");
  return result as UploadedMedia;
}
