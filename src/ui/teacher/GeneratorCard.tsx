import { GENERATOR } from "../../config";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import type { GeneratorView } from "./useGenerator";
import settings from "./SettingsScreen.module.css";
import styles from "./GeneratorCard.module.css";

export const modelSizeMB = (modelId: string | undefined) =>
  (GENERATOR.downloadMB[modelId ?? ""] ?? GENERATOR.downloadMB[GENERATOR.modelId]).toLocaleString(
    "ko-KR",
  );

export function GeneratorCard({ generator }: { generator: GeneratorView }) {
  const { capability, engine } = generator;
  const status = capability?.status;
  return (
    <Card title="초안 자동 교체">
      {capability === null && <p className={settings.text}>PC 사양을 확인하는 중입니다</p>}
      {status === "unavailable" && (
        <>
          <p className={settings.text}>
            이 PC에서는 자동 교체를 사용할 수 없습니다. 치환 초안과 senGPT용 프롬프트는 그대로
            사용할 수 있습니다.
          </p>
          <div>
            <Button variant="secondary" onClick={generator.recheck}>
              사양 다시 검사
            </Button>
          </div>
        </>
      )}
      {status !== undefined && status !== "unavailable" && engine.status === "loading" && (
        <p
          className={settings.text}
        >{`초안 보조 모델 내려받는 중 ${Math.round(engine.progress * 100)}%`}</p>
      )}
      {status !== undefined && status !== "unavailable" && engine.status === "failed" && (
        <>
          <p className={settings.text}>초안 보조 모델을 불러오지 못했습니다</p>
          <div>
            <Button variant="secondary" onClick={generator.download}>
              다시 시도
            </Button>
          </div>
        </>
      )}
      {status === "not-downloaded" && engine.status === "idle" && (
        <>
          <p
            className={settings.text}
          >{`초안 보조 모델(약 ${modelSizeMB(capability?.modelId)}MB)을 내려받으면, 초안을 만든 뒤에 과거 주제가 남은 표현을 이 PC에서 자동으로 바꿉니다.`}</p>
          <div>
            <Button variant="secondary" onClick={generator.download}>
              모델 내려받기
            </Button>
          </div>
        </>
      )}
      {(status === "ready" || status === "slow") &&
        engine.status !== "loading" &&
        engine.status !== "failed" && (
          <>
            <p className={settings.text}>초안 보조 모델 준비됨</p>
            <label className={styles.check}>
              <input
                type="checkbox"
                checked={generator.autoReplace}
                onChange={() => generator.setAutoReplace(!generator.autoReplace)}
              />
              초안을 만든 뒤 자동 교체 실행
            </label>
          </>
        )}
      {status === "slow" && (
        <p className={settings.text}>
          이 PC에서는 자동 교체가 느릴 수 있어 기본으로 꺼 두었습니다.
        </p>
      )}
    </Card>
  );
}
