import { useState } from "react";
import type { DocType } from "../../core/types";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { InputField } from "../components/InputField";
import { ErrorAlert } from "../teacher/ErrorAlert";
import { STORAGE_ERROR } from "../teacher/useDataFile";
import { StorageError, useAdmin } from "./useAdminStore";
import styles from "./TypesScreen.module.css";

const MSG = { needName: "유형 이름을 입력해 주세요.", added: "유형을 추가했습니다." };
const usedBy = (n: number) => `이 유형을 사용하는 기안이 ${n}건 있습니다.`;

/** The unused id with the smallest two-digit number: type-01, type-02, … */
export function nextTypeId(types: DocType[]): string {
  const used = new Set(types.map((t) => t.id));
  for (let n = 1; ; n++) {
    const id = `type-${String(n).padStart(2, "0")}`;
    if (!used.has(id)) return id;
  }
}

export function TypesScreen() {
  const store = useAdmin();
  const { docTypes, docs } = store.snapshot;
  const [name, setName] = useState("");
  const [problems, setProblems] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);

  const run = async (action: () => Promise<void>) => {
    setProblems([]);
    setNotice(null);
    try {
      await action();
    } catch (e) {
      if (!(e instanceof StorageError)) throw e;
      setProblems([STORAGE_ERROR]);
    }
  };
  const add = () => {
    const trimmed = name.trim();
    if (trimmed === "") {
      setProblems([MSG.needName]);
      setNotice(null);
      return;
    }
    void run(async () => {
      await store.saveDocTypes([
        ...docTypes,
        { id: nextTypeId(docTypes), name: trimmed, template: { title: "", body: [], fields: [] } },
      ]);
      setName("");
      setNotice(MSG.added);
    });
  };
  const remove = (t: DocType) => {
    if (docs.some((d) => d.typeId === t.id)) return;
    void run(() => store.saveDocTypes(docTypes.filter((x) => x.id !== t.id)));
  };

  return (
    <div className={styles.screen}>
      {notice && (
        <p role="status" className={styles.notice}>
          {notice}
        </p>
      )}
      <ErrorAlert errors={problems.map((message) => ({ message }))} />
      <Card title="기본 서식">
        {docTypes.length === 0 ? (
          <p className={styles.empty}>기안 유형이 없습니다. 아래에서 추가해 주세요.</p>
        ) : (
          <ul className={styles.list}>
            {docTypes.map((t) => {
              const n = docs.filter((d) => d.typeId === t.id).length;
              return (
                <li key={t.id} className={styles.item}>
                  <span className={styles.name}>{t.name}</span>
                  <span className={styles.count}>{`사용하는 기안 ${n}건`}</span>
                  <a href={`#/admin/types/${encodeURIComponent(t.id)}`}>편집</a>
                  <Button variant="ghost" disabled={n > 0} onClick={() => remove(t)}>
                    삭제
                  </Button>
                  {n > 0 && <span className={styles.blocked}>{usedBy(n)}</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <Card title="유형 추가">
        <div className={styles.add}>
          <InputField label="유형 이름" value={name} onChange={setName} className={styles.grow} />
          <Button onClick={add}>유형 추가</Button>
        </div>
      </Card>
    </div>
  );
}
