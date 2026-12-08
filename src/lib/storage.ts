/**
 * Capa de almacenamiento aislada.
 *
 * Hoy guarda el simulador en sessionStorage (solo para sobrevivir a una
 * recarga accidental). Para conectar una base de datos en el futuro basta con
 * reimplementar estas funciones (son asíncronas a propósito) sin tocar la UI.
 */
import type { SimulatorData } from "./types";

const KEY = "simulador-cuestionarios:v1";

export interface StorageAdapter {
  saveSimulator(data: SimulatorData): Promise<void>;
  loadSimulator(): Promise<SimulatorData | null>;
  clearSimulator(): Promise<void>;
}

function hasSession(): boolean {
  try {
    return typeof window !== "undefined" && !!window.sessionStorage;
  } catch {
    return false;
  }
}

export const storage: StorageAdapter = {
  async saveSimulator(data) {
    if (!hasSession()) return;
    try {
      window.sessionStorage.setItem(KEY, JSON.stringify(data));
    } catch {
      // Cuota llena o modo privado: se ignora, la app funciona igual en memoria.
    }
  },
  async loadSimulator() {
    if (!hasSession()) return null;
    try {
      const raw = window.sessionStorage.getItem(KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SimulatorData;
      if (!parsed || !Array.isArray(parsed.questions)) return null;
      return parsed;
    } catch {
      return null;
    }
  },
  async clearSimulator() {
    if (!hasSession()) return;
    try {
      window.sessionStorage.removeItem(KEY);
    } catch {
      // nada
    }
  },
};
