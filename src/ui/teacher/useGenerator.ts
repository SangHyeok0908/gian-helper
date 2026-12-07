import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { GENERATOR } from "../../config";
import { decideStatus, probeGpu, type Capability, type GpuProbe } from "../../ml/capability";
import type { GeneratorClient, GeneratorState } from "../../ml/generatorClient";
import {
  DEFAULT_GENERATOR_SETTINGS,
  loadGeneratorSettings,
  saveGeneratorSettings,
  type GeneratorSettings,
} from "../../storage/generatorSettings";

export interface GeneratorView {
  capability: Capability | null; // null이면 검사 중
  engine: GeneratorState;
  /** 선생님이 고른 값, 고르지 않았으면 status가 "ready"이고 GENERATOR.defaultOn일 때 true. unavailable·not-downloaded면 항상 false */
  autoReplace: boolean;
  offerPending: boolean; // status가 not-downloaded이고 offered가 false
  client: GeneratorClient | null;
  recheck(): void;
  download(): void;
  setAutoReplace(on: boolean): void;
  dismissOffer(): void;
}

const IDLE: GeneratorState = { status: "idle", progress: 0, text: "" };
const noop = () => {};
const noopSubscribe = () => noop;
const UNAVAILABLE_VIEW: GeneratorView = {
  capability: { status: "unavailable", modelId: "", checkedAt: "", reason: "no-webgpu" },
  engine: IDLE,
  autoReplace: false,
  offerPending: false,
  client: null,
  recheck: noop,
  download: noop,
  setAutoReplace: noop,
  dismissOffer: noop,
};

const usable = (c: Capability | null) => c?.status === "ready" || c?.status === "slow";

function buildCapability(
  modelId: string,
  probe: GpuProbe,
  cached: boolean,
  speed: number | undefined,
): Capability {
  const status = decideStatus(probe, cached, speed, GENERATOR.minDecodeTokensPerSec);
  const cap: Capability = { status, modelId, checkedAt: new Date().toISOString() };
  if (!probe.ok) cap.reason = probe.reason;
  else {
    cap.adapter = probe.adapter;
    if (cached && speed !== undefined) cap.decodeTokensPerSec = speed;
  }
  return cap;
}

export function useGenerator(
  client: GeneratorClient | null,
  gpu: GPU | undefined = typeof navigator === "undefined" ? undefined : navigator.gpu,
): GeneratorView {
  const engine = useSyncExternalStore(
    (fn) => (client ? client.subscribe(fn) : noopSubscribe()),
    () => (client ? client.getState() : IDLE),
  );
  const [settings, setSettings] = useState<GeneratorSettings>(DEFAULT_GENERATOR_SETTINGS);
  const [capability, setCapability] = useState<Capability | null>(null);
  const [checkRun, setCheckRun] = useState(0);
  const probeRef = useRef<GpuProbe | null>(null);
  const measuredRef = useRef(false);
  const gpuRef = useRef(gpu);
  gpuRef.current = gpu; // gpu가 바뀌어도 다시 검사하지 않는다. 다시 검사는 recheck로만 한다.

  // 사양 검사: 저장값을 읽고, GPU와 캐시를 확인하여 상태를 정해 저장한다.
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    void (async () => {
      const saved = await loadGeneratorSettings();
      if (cancelled) return;
      const probe = await probeGpu(gpuRef.current, client.modelId);
      if (cancelled) return;
      probeRef.current = probe;
      const cached = probe.ok ? await client.isCached() : false;
      if (cancelled) return;
      const speed =
        saved.capability?.modelId === client.modelId
          ? saved.capability.decodeTokensPerSec
          : undefined;
      const next = buildCapability(client.modelId, probe, cached, speed);
      measuredRef.current = false;
      setSettings(saved);
      setCapability(next);
      await saveGeneratorSettings({ capability: next }).catch(() => undefined);
      if (cancelled) return;
      // 화면에 보이는 autoReplace와 같은 규칙: 고르지 않았으면 준비된 PC에서 GENERATOR.defaultOn을 따른다.
      const wants = saved.autoReplace ?? (next.status === "ready" && GENERATOR.defaultOn);
      if (usable(next) && wants) client.load();
    })();
    return () => {
      cancelled = true;
    };
  }, [client, checkRun]);

  // 엔진이 준비되면 내려받은 것으로 보고 상태를 바로 고치고, 불러오기 실패 표시를 지운다.
  useEffect(() => {
    if (!client || engine.status !== "ready" || !capability) return;
    const probe = probeRef.current;
    if (!probe?.ok || capability.status === "unavailable") return;
    if (capability.status !== "not-downloaded" && capability.reason !== "load-failed") return;
    const next = buildCapability(client.modelId, probe, true, capability.decodeTokensPerSec);
    setCapability(next);
    void saveGeneratorSettings({ capability: next }).catch(() => undefined);
  }, [client, engine.status, capability]);

  // 상태가 정리된 뒤에도 속도를 모르면 한 번 재서 ready·slow로 다듬는다.
  const settledNoSpeed =
    capability !== null &&
    usable(capability) &&
    capability.reason !== "load-failed" &&
    capability.decodeTokensPerSec === undefined;
  useEffect(() => {
    if (!client || engine.status !== "ready") {
      measuredRef.current = false;
      return;
    }
    const probe = probeRef.current;
    if (!settledNoSpeed || !probe?.ok || measuredRef.current) return;
    measuredRef.current = true;
    let cancelled = false;
    void (async () => {
      let speed: number;
      try {
        speed = await client.measureSpeed();
      } catch {
        return;
      }
      if (cancelled) return;
      const next = buildCapability(client.modelId, probe, true, speed);
      setCapability(next);
      await saveGeneratorSettings({ capability: next }).catch(() => undefined);
    })();
    return () => {
      cancelled = true;
    };
  }, [client, engine.status, settledNoSpeed]);

  // 엔진을 불러오다 실패하면 사유를 남긴다.
  useEffect(() => {
    if (
      !client ||
      engine.status !== "failed" ||
      !capability ||
      capability.status === "unavailable" ||
      capability.reason === "load-failed"
    )
      return;
    const next: Capability = { ...capability, reason: "load-failed" };
    setCapability(next);
    void saveGeneratorSettings({ capability: next }).catch(() => undefined);
  }, [client, engine.status, capability]);

  const recheck = useCallback(() => setCheckRun((n) => n + 1), []);
  const download = useCallback(() => {
    client?.load();
  }, [client]);
  const setAutoReplace = useCallback(
    (on: boolean) => {
      if (!client) return;
      setSettings((s) => ({ ...s, autoReplace: on }));
      void saveGeneratorSettings({ autoReplace: on }).catch(() => undefined);
      if (on && usable(capability)) client.load();
    },
    [client, capability],
  );
  const dismissOffer = useCallback(() => {
    if (!client) return;
    setSettings((s) => ({ ...s, offered: true }));
    void saveGeneratorSettings({ offered: true }).catch(() => undefined);
  }, [client]);

  if (!client) return UNAVAILABLE_VIEW;

  const status = capability?.status;
  const eligible =
    (status === "ready" || status === "slow") &&
    engine.status !== "failed" &&
    capability?.reason !== "load-failed";
  const autoReplace =
    eligible && (settings.autoReplace ?? (status === "ready" && GENERATOR.defaultOn));
  return {
    capability,
    engine,
    autoReplace,
    offerPending: status === "not-downloaded" && !settings.offered,
    client,
    recheck,
    download,
    setAutoReplace,
    dismissOffer,
  };
}
