import fs from 'fs';
import path from 'path';
import { SavedMonth } from '../domain/types.js';

// Usar DATA_PATH del entorno o el directorio actual
const BASE_DIR = process.env.DATA_PATH || process.cwd();
const DATA_DIR = path.join(BASE_DIR, 'data');
const MONTHS_FILE = path.join(DATA_DIR, 'savedMonths.json');

console.log('ScheduleStorage usando directorio:', DATA_DIR);

// Asegurar que el directorio data existe
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export function loadMonths(): SavedMonth[] {
  try {
    if (!fs.existsSync(MONTHS_FILE)) {
      return [];
    }
    const data = fs.readFileSync(MONTHS_FILE, 'utf-8');
    return JSON.parse(data);
  } catch (error) {
    console.error('Error loading months:', error);
    return [];
  }
}

export function saveMonths(months: SavedMonth[]): void {
  try {
    fs.writeFileSync(MONTHS_FILE, JSON.stringify(months, null, 2), 'utf-8');
  } catch (error) {
    console.error('Error saving months:', error);
    throw error;
  }
}

export function addOrUpdateMonth(month: SavedMonth): void {
  const months = loadMonths();
  const existingIndex = months.findIndex(m => m.id === month.id);
  
  if (existingIndex >= 0) {
    // Mes ya existe, combinar semanas
    const existingMonth = months[existingIndex];
    
    // Actualizar o agregar cada semana del nuevo mes
    month.weeks.forEach(newWeek => {
      const weekIndex = existingMonth.weeks.findIndex(w => w.weekDate === newWeek.weekDate);
      
      if (weekIndex >= 0) {
        // Sobrescribir la semana existente
        existingMonth.weeks[weekIndex] = newWeek;
      } else {
        // Agregar nueva semana
        existingMonth.weeks.push(newWeek);
      }
    });
    
    // Ordenar semanas por fecha
    existingMonth.weeks.sort((a, b) => 
      new Date(a.weekDate).getTime() - new Date(b.weekDate).getTime()
    );
    
    months[existingIndex] = existingMonth;
  } else {
    months.push(month);
  }
  
  // Ordenar por año y mes
  months.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    return a.month - b.month;
  });
  
  saveMonths(months);
}

export function deleteMonth(id: string): void {
  const months = loadMonths();
  const filtered = months.filter(m => m.id !== id);
  saveMonths(filtered);
}

export function getMonth(id: string): SavedMonth | undefined {
  const months = loadMonths();
  return months.find(m => m.id === id);
}

export function deleteWeek(monthId: string, weekDate: string): void {
  const months = loadMonths();
  const month = months.find(m => m.id === monthId);
  
  if (month) {
    month.weeks = month.weeks.filter(w => w.weekDate !== weekDate);
    
    // Si el mes quedó sin semanas, eliminarlo
    if (month.weeks.length === 0) {
      deleteMonth(monthId);
    } else {
      saveMonths(months);
    }
  }
}
