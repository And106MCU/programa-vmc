import { AssignmentType } from './types.js';

// Core catalog of assignment types.
export const ASSIGNMENT_TYPES: AssignmentType[] = [
  // Fixed opening
  { code: 'PRESIDENTE', name: 'Presidente', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'FIJA', positionHint: 0 },
  { code: 'ORACION_INICIAL', name: 'Oración Inicial', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'FIJA', positionHint: 1 },
  // Tesoros
  { code: 'DISCURSO_TESOROS_1', name: 'Discurso (Tesoros)', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'TESOROS', positionHint: 2 },
  { code: 'PERLAS', name: 'Perlas Escondidas', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'TESOROS', positionHint: 3 },
  { code: 'LECTURA', name: 'Lectura de la Biblia', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'TESOROS', positionHint: 4 },
  // Seamos Mejores Maestros (variable sequence of 3+)
  { code: 'EMP_CONV', name: 'Empiece Conversaciones', minParticipants: 2, maxParticipants: 2, category: 'MEJORES_MAESTROS', positionHint: 10, variable: true },
  { code: 'REV', name: 'Haga Revisitas', minParticipants: 2, maxParticipants: 2, category: 'MEJORES_MAESTROS', positionHint: 11, variable: true },
  { code: 'DISC', name: 'Haga Discípulos', minParticipants: 2, maxParticipants: 2, category: 'MEJORES_MAESTROS', positionHint: 12, variable: true },
  { code: 'EXPLIQUE', name: 'Explique sus Creencias', minParticipants: 1, maxParticipants: 2, maleOnly: false, category: 'MEJORES_MAESTROS', positionHint: 13, variable: true },
  { code: 'DISCURSO_MM', name: 'Discurso (MM)', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'MEJORES_MAESTROS', positionHint: 14, variable: true },
  // Vida Cristiana
  { code: 'ANALISIS', name: 'Análisis con el Auditorio', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'VIDA_CRISTIANA', positionHint: 20, variable: true },
  { code: 'NECESIDADES', name: 'Necesidades de la Congregación', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'VIDA_CRISTIANA', positionHint: 21, variable: true },
  { code: 'ESPECIAL', name: 'Asignación Especial', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'VIDA_CRISTIANA', positionHint: 22, variable: true },
  { code: 'ESTUDIO', name: 'Estudio Bíblico de la Congregación (Conductor y Lector)', minParticipants: 2, maxParticipants: 2, maleOnly: true, category: 'VIDA_CRISTIANA', positionHint: 23 },
  { code: 'ORACION_FINAL', name: 'Oración Final', minParticipants: 1, maxParticipants: 1, maleOnly: true, category: 'FIJA', positionHint: 30 },
];

export function getAssignmentType(code: string) {
  return ASSIGNMENT_TYPES.find(a => a.code === code);
}
