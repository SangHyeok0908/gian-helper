import { useState } from "react";
import type { Block } from "../../core/types";
import { readBodyFile } from "../../input/readBodyFile";
import { Button } from "../components/Button";
import { FilePickButton } from "../teacher/FilePickButton";
import styles from "./BodyInput.module.css";

export interface BodyInputProps {
  docNumber?: string;
  onBody(body: Block[] | null): void;
  allowEmpty: boolean;
  disabled: boolean;
}

/** Reads one 본문 file (.odt). A file that cannot be read leaves the body as it is and shows why. */
export function BodyInput({ docNumber, onBody, allowEmpty, disabled }: BodyInputProps) {
  const [error, setError] = useState<string | null>(null);

  const pick = async (files: File[]) => {
    setError(null);
    const read = await readBodyFile(files[0]);
    if (!read.ok) {
      setError(read.message);
      return;
    }
    if (
      docNumber &&
      read.docNumber &&
      read.docNumber !== docNumber &&
      !window.confirm(
        `선택한 파일의 문서번호(${read.docNumber})가 이 기안의 문서번호(${docNumber})와 다릅니다. 그래도 넣을까요?`,
      )
    )
      return;
    onBody(read.body);
  };

  return (
    <div className={styles.input}>
      <div className={styles.buttons}>
        <FilePickButton
          label="본문 파일 선택"
          variant="secondary"
          accept=".odt"
          disabled={disabled}
          onPick={(files) => void pick(files)}
        />
        {allowEmpty && (
          <Button
            variant="ghost"
            disabled={disabled}
            onClick={() => {
              setError(null);
              onBody(null);
            }}
          >
            본문 없이 목록만
          </Button>
        )}
      </div>
      <p className={styles.hint}>
        K-에듀파인의 &apos;PC에 저장&apos;으로 받은 본문 파일(.odt)을 선택해 주세요.
      </p>
      {error && (
        <p role="alert" className={styles.error}>
          {error}
        </p>
      )}
    </div>
  );
}
