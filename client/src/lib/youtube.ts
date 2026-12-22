// The embeddable address of a YouTube video link (youtu.be/ID, youtube.com/watch?v=ID, /shorts/ID, /embed/ID or /live/ID),
// or null when the link isn't one. The server accepts the same shapes.
export function youtubeEmbedUrl(link: string): string | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }

  let id: string | null | undefined = null;
  if (url.hostname === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (/^((www|m)\.)?youtube\.com$/.test(url.hostname)) {
    id = url.pathname === "/watch" ? url.searchParams.get("v") : url.pathname.match(/^\/(?:shorts|embed|live)\/([\w-]+)/)?.[1];
  }
  return id && /^[\w-]+$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null;
}
