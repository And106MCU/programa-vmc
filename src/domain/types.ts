export type Gender = 'M' | 'F';
export type Privilege = 'Anciano' | 'Siervo Ministerial';

export interface Participant {
  id: string;
  firstName: string;
  lastName: string;
  gender: Gender;
  active?: boolean;
  privilege?: Privilege; // solo para género masculino: 'Anciano' o 'Siervo Ministerial'
  roles?: string[];
  name?: string;
}

export type PartCategory = 'TESOROS' | 'MEJORES_MAESTROS' | 'VIDA_CRISTIANA' | 'FIJA';

export interface AssignmentType {
  code: string; // e.g. DISCURSO_TESOROS_1, PERLAS, LECTURA, EMP_CONV, REV, DISC, EXPLIQUE, DISCURSO_MM, ANALISIS, NECESIDADES, ESTUDIO, ORACION_INICIAL, ORACION_FINAL, PRESIDENTE
  name: string;
  minParticipants: number;
  maxParticipants: number;
  maleOnly?: boolean;
  requiresPrivilege?: boolean; // requiere Anciano o Siervo Ministerial
  category: PartCategory;
  positionHint?: number;
  variable?: boolean;
  notes?: string;
}

export interface ScheduledPart {
  id: string; // unique id for this scheduled part
  typeCode: string;
  weekDate: string; // ISO date of meeting day (e.g. 2025-09-04)
  participantIds: string[]; // 1 or 2
  metadata?: Record<string, any>;
  fulfilled?: boolean; // true = cumplió, false = no cumplió, undefined = pendiente
  notes?: string; // notas sobre la asignación
}

export interface MeetingWeekTemplatePart {
  typeCode: string;
  // for variable sections, we just include them as needed
}

export interface MeetingConfig {
  meetingWeekday: number; // 0-6 (Sunday=0)
  cycleMonths: number; // produce schedule for this many months (e.g. 2)
  startDate: string; // ISO date inside the first cycle
}

export interface SavedMonth {
  id: string; // "2025-11"
  year: number;
  month: number; // 0-11
  monthName: string; // "November 2025"
  weeks: WeekGroup[];
}

// Tipos de semanas especiales
export type SpecialWeekType = 
  | 'normal'
  | 'asamblea_regional' 
  | 'asamblea_circuito' 
  | 'conmemoracion' 
  | 'visita_superintendente';

export interface SpecialWeekConfig {
  type: SpecialWeekType;
  discourseTitle?: string; // Solo para visita_superintendente
  superintendentName?: string; // Solo para visita_superintendente
}

export interface WeekGroup {
  weekDate: string; // ISO date (lunes de la semana)
  dateRange: string; // "Nov 01-07"
  parts: ScheduledPart[];
  specialWeek?: SpecialWeekConfig; // Configuración de semana especial
}

export interface GenerationOptions {
  weeks: string[]; // precomputed week dates
  availableTypes: AssignmentType[];
  participants: Participant[];
  history: ScheduledPart[]; // previous cycle to avoid repeats
  constraints?: GenerationConstraints;
}

export interface GenerationConstraints {
  minWeeksBetweenSameTypeForPerson?: number; // e.g. 3
  maxAppearancesInCyclePerPerson?: number; // total parts in this generated period
  preferAlternationGenderForVariable?: boolean;
}

export interface GenerationResult {
  parts: ScheduledPart[];
  warnings: string[];
}
