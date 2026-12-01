export type Download = (filename: string, text: string) => void;

// Saves text as a file through a temporary object URL; tests pass their own Download instead.
// The link is clicked while attached and the URL is revoked a tick later: some browsers cancel a
// download whose anchor is detached or whose URL is revoked in the same task as the click.
export const downloadText: Download = (filename, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
