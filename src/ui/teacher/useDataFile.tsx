import { useCallback, useEffect, useState } from "react";
import { embeddingMatches, parseDataFile, type DataFileError } from "../../core/dataFile";
import { loadData, replaceData, type LoadedData } from "../../storage/teacherDb";

export interface AppData {
  loaded: LoadedData;
  vectorsUsable: boolean;
}
export type DataState = "loading" | "empty" | "ready" | "storage-error";

export const UNREADABLE =
  "데이터 파일을 읽을 수 없습니다. 교내 공유 드라이브에서 받은 파일인지 확인해 주세요.";
const STORAGE_ERROR =
  "이 브라우저에서는 데이터를 저장할 수 없습니다. 일반 창에서 다시 열어 주세요.";

export { STORAGE_ERROR };

const toAppData = (loaded: LoadedData): AppData => ({
  loaded,
  vectorsUsable: embeddingMatches(loaded.meta.embedding),
});
const fail = (message: string): DataFileError[] => [{ code: "not-json-object", path: "", message }];

export function useDataFile(): {
  state: DataState;
  data: AppData | null;
  errors: DataFileError[];
  importFile(file: File): Promise<void>;
} {
  const [state, setState] = useState<DataState>("loading");
  const [data, setData] = useState<AppData | null>(null);
  const [errors, setErrors] = useState<DataFileError[]>([]);

  useEffect(() => {
    let cancelled = false;
    loadData().then(
      (loaded) => {
        if (cancelled) return;
        if (loaded) {
          setData(toAppData(loaded));
          setState("ready");
        } else setState("empty");
      },
      () => {
        if (!cancelled) setState("storage-error");
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);

  const importFile = useCallback(async (file: File) => {
    let json: unknown;
    try {
      json = JSON.parse(await file.text());
    } catch {
      setErrors(fail(UNREADABLE));
      return;
    }
    const result = parseDataFile(json);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    try {
      await replaceData(result.data);
      const loaded = await loadData();
      if (!loaded) throw new Error("empty after replace");
      setData(toAppData(loaded));
      setState("ready");
      setErrors([]);
    } catch {
      setErrors(fail(STORAGE_ERROR));
    }
  }, []);

  return { state, data, errors, importFile };
}
