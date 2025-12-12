import { promises as fs } from 'fs';
import path from 'path';
import { Participant } from '../domain/types.js';

// Usar DATA_PATH del entorno o el directorio actual
const BASE_DIR = process.env.DATA_PATH || process.cwd();
const DATA_DIR = path.join(BASE_DIR, 'data');
const PARTICIPANTS_FILE = path.join(DATA_DIR, 'participants.json');
const WEEK_CONFIGS_FILE = path.join(DATA_DIR, 'weekConfigs.json');

console.log('Storage usando directorio:', DATA_DIR);

export interface VariableWeekConfig {
  weekDate: string;
  extraParts: string[];
  manualAssignments: { partId?: string; typeCode: string; participantIds: string[] }[];
}

// Asegurar que el directorio data existe
async function ensureDataDir(): Promise<void> {
  try {
    await fs.mkdir(DATA_DIR, { recursive: true });
  } catch (error) {
    // Ignorar si ya existe
  }
}

// Cargar participantes
export async function loadParticipants(): Promise<Participant[]> {
  try {
    await ensureDataDir();
    const data = await fs.readFile(PARTICIPANTS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    // Si no existe el archivo, retornar datos por defecto y guardarlos
    console.log('Cargando participantes por defecto (archivo no encontrado)');
    const defaultParticipants = [
      { id: 'p1', firstName: 'a', lastName: 'f', gender: 'M' as const },
      { id: 'p2', firstName: 'b', lastName: 'h', gender: 'M' as const },
      { id: 'p3', firstName: 'v', lastName: 'b', gender: 'F' as const },
    ];
    // Guardar automáticamente los datos por defecto
    await saveParticipants(defaultParticipants);
    return defaultParticipants;
  }
}

// Guardar participantes
export async function saveParticipants(participants: Participant[]): Promise<void> {
  try {
    await ensureDataDir();
    await fs.writeFile(PARTICIPANTS_FILE, JSON.stringify(participants, null, 2), 'utf-8');
    console.log('Participantes guardados:', participants.length);
  } catch (error) {
    console.error('Error guardando participantes:', error);
    throw error;
  }
}

// Cargar configuraciones de semanas
export async function loadWeekConfigs(): Promise<Record<string, VariableWeekConfig>> {
  try {
    await ensureDataDir();
    const data = await fs.readFile(WEEK_CONFIGS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    // Si no existe el archivo, retornar objeto vacío y guardarlo
    console.log('Cargando weekConfigs vacío (archivo no encontrado)');
    const emptyConfigs = {};
    await saveWeekConfigs(emptyConfigs);
    return emptyConfigs;
  }
}

// Guardar configuraciones de semanas
export async function saveWeekConfigs(weekConfigs: Record<string, VariableWeekConfig>): Promise<void> {
  try {
    await ensureDataDir();
    await fs.writeFile(WEEK_CONFIGS_FILE, JSON.stringify(weekConfigs, null, 2), 'utf-8');
    console.log('Week configs guardados:', Object.keys(weekConfigs).length);
  } catch (error) {
    console.error('Error guardando week configs:', error);
    throw error;
  }
}
