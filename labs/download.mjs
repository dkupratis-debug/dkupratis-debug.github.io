/** Request a local download. A true result does not confirm that a file was saved. */
export function requestDownload(text, filename, type = 'text/plain;charset=utf-8') {
  let url;
  let link;
  let requested = false;
  try {
    url = URL.createObjectURL(new Blob([text], { type }));
    link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.hidden = true;
    document.body.append(link);
    link.click();
    requested = true;
  } catch {
    // The caller can expose the same text for manual copying.
  } finally {
    try { link?.remove(); } catch { /* Cleanup must not interrupt the caller. */ }
    if (url !== undefined) {
      const release = () => {
        try { URL.revokeObjectURL(url); } catch { /* The page can still offer manual copying. */ }
      };
      if (requested) {
        // Give the browser time to begin reading the Blob before releasing it.
        try { setTimeout(release, 1000); } catch { release(); }
      } else release();
    }
  }
  return requested;
}
