import { describe, expect, it } from "vitest";
import { classifyBlendshapesToEmotion } from "./emotionAnalyzer";

describe("classifyBlendshapesToEmotion", () => {
  it("classifies a calm resting face as neutral (never forcing happy)", () => {
    const res = classifyBlendshapesToEmotion({
      mouthSmileLeft: 0.04,
      mouthSmileRight: 0.05,
      browDownLeft: 0.03,
      browDownRight: 0.03,
      jawOpen: 0.02,
      mouthFrownLeft: 0.04,
      mouthFrownRight: 0.05,
    });
    expect(res.predictedExpression).toBe("neutral");
    expect(res.confidence).toBeGreaterThan(0.5);
  });

  it("classifies genuine smile cues as happy", () => {
    const res = classifyBlendshapesToEmotion({
      mouthSmileLeft: 0.72,
      mouthSmileRight: 0.75,
      cheekSquintLeft: 0.55,
      cheekSquintRight: 0.52,
    });
    expect(res.predictedExpression).toBe("happy");
  });

  it("classifies furrowed brows and pressed mouth as angry", () => {
    const res = classifyBlendshapesToEmotion({
      browDownLeft: 0.68,
      browDownRight: 0.71,
      eyeSquintLeft: 0.42,
      eyeSquintRight: 0.4,
      mouthPressLeft: 0.45,
      mouthPressRight: 0.45,
    });
    expect(res.predictedExpression).toBe("angry");
  });

  it("classifies downturned corners and inner brow lift as sad", () => {
    const res = classifyBlendshapesToEmotion({
      mouthFrownLeft: 0.64,
      mouthFrownRight: 0.62,
      browInnerUp: 0.55,
    });
    expect(res.predictedExpression).toBe("sad");
  });

  it("classifies dropped jaw and raised outer brows as surprise", () => {
    const res = classifyBlendshapesToEmotion({
      jawOpen: 0.75,
      browOuterUpLeft: 0.62,
      browOuterUpRight: 0.6,
      eyeWideLeft: 0.48,
      eyeWideRight: 0.46,
    });
    expect(res.predictedExpression).toBe("surprise");
  });

  it("classifies nose sneer and upper lip raise as disgust", () => {
    const res = classifyBlendshapesToEmotion({
      noseSneerLeft: 0.7,
      noseSneerRight: 0.68,
      mouthUpperUpLeft: 0.5,
      mouthUpperUpRight: 0.5,
    });
    expect(res.predictedExpression).toBe("disgust");
  });

  it("classifies wide eyes, inner brow raise, and stretched mouth as fear", () => {
    const res = classifyBlendshapesToEmotion({
      eyeWideLeft: 0.75,
      eyeWideRight: 0.72,
      browInnerUp: 0.65,
      mouthStretchLeft: 0.55,
      mouthStretchRight: 0.55,
    });
    expect(res.predictedExpression).toBe("fear");
  });

  it("subtracts user resting brow baseline so relaxed natural brows read neutral instead of angry", () => {
    const baseline = {
      browDownLeft: 0.3,
      browDownRight: 0.28,
      eyeSquintLeft: 0.22,
      eyeSquintRight: 0.2,
    };
    const res = classifyBlendshapesToEmotion(
      {
        browDownLeft: 0.31,
        browDownRight: 0.29,
        eyeSquintLeft: 0.21,
        eyeSquintRight: 0.21,
      },
      baseline
    );
    expect(res.predictedExpression).toBe("neutral");
  });
});
