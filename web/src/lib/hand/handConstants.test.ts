import { HandLandmarker } from "@mediapipe/tasks-vision";
import { expect, test } from "vitest";
import { HAND_CONNECTIONS } from "./handConstants";

test("HAND_CONNECTIONS khớp đúng thư viện MediaPipe", () => {
  expect(HAND_CONNECTIONS.map(({ start, end }) => ({ start, end }))).toEqual(
    HandLandmarker.HAND_CONNECTIONS.map(({ start, end }) => ({ start, end })),
  );
});
