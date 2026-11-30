import { InputBus } from "./inputBus";

/** Một bus duy nhất cho toàn ứng dụng (phía client). */
let bus: InputBus | null = null;

export function getInputBus(): InputBus {
  bus ??= new InputBus();
  return bus;
}
