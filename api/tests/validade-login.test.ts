import { describe, expect, it } from "vitest";
import { validadeLoginAdmin } from "../src/services/validadeLogin.js";

// Brasília é UTC-3 o ano todo.
const em = (iso: string) => new Date(`${iso}-03:00`);
const horas = (s: number) => s / 3600;

describe("validade do login do admin", () => {
  it("vale até as 22:45 do mesmo dia", () => {
    expect(horas(validadeLoginAdmin(em("2026-12-10T14:45:00")))).toBe(8);
    expect(validadeLoginAdmin(em("2026-12-10T22:44:30"))).toBe(30);
  });

  it("nunca passa de 12 h", () => {
    expect(horas(validadeLoginAdmin(em("2026-12-10T08:00:00")))).toBe(12);
  });

  it("login depois das 22:45 vale 12 h (até a manhã seguinte)", () => {
    expect(horas(validadeLoginAdmin(em("2026-12-10T22:45:00")))).toBe(12);
    expect(horas(validadeLoginAdmin(em("2026-12-10T23:30:00")))).toBe(12);
  });

  it("login de madrugada vale 12 h", () => {
    expect(horas(validadeLoginAdmin(em("2026-12-11T02:00:00")))).toBe(12);
  });
});
