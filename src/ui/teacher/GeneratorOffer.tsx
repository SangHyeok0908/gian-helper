import { GENERATOR } from "../../config";
import { Button } from "../components/Button";
import { Card } from "../components/Card";
import { modelSizeMB } from "./GeneratorCard";
import type { GeneratorView } from "./useGenerator";
import settings from "./SettingsScreen.module.css";
import styles from "./GeneratorOffer.module.css";

export function GeneratorOffer({ generator }: { generator: GeneratorView }) {
  // 기본값이 꺼짐이면 쓰기 화면에서는 제안하지 않는다(설정 화면의 카드에서 내려받을 수 있다).
  // 이미 내려받는 중이거나 준비되었으면 제안할 것이 없다.
  const engine = generator.engine.status;
  if (!GENERATOR.defaultOn || !generator.offerPending || engine === "loading" || engine === "ready")
    return null;
  return (
    <Card title="이 PC에서 초안 보조 모델을 사용할 수 있습니다">
      <div className={styles.offer}>
        <p
          className={settings.text}
        >{`모델(약 ${modelSizeMB(generator.capability?.modelId)}MB)을 내려받으면 초안을 만든 뒤에 과거 주제가 남은 표현을 자동으로 바꿉니다. 내려받기는 처음 한 번만 필요하며, 설정 화면에서 나중에 내려받을 수도 있습니다.`}</p>
        <div className={styles.actions}>
          <Button
            onClick={() => {
              generator.download();
              generator.dismissOffer();
            }}
          >
            내려받기
          </Button>
          <Button variant="secondary" onClick={generator.dismissOffer}>
            나중에
          </Button>
        </div>
      </div>
    </Card>
  );
}
