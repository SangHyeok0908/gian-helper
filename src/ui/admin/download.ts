export type Download = (filename: string, text: string) => void;

// Saves text as a file through a temporary object URL; tests pass their own Download instead.
export const downloadText: Download = (filename, text) => {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
};
