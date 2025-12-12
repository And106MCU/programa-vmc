import { v4 as uuid } from 'uuid';
import { AssignmentType, GenerationConstraints, GenerationOptions, GenerationResult, Participant, ScheduledPart } from './types';
import { getAssignmentType } from './assignmentTypes';

interface PersonStats {
  totalAssigned: number;
  lastWeekForType: Record<string, number>; // typeCode -> week index
}

function buildWeeks(startDateISO: string, weekday: number, months: number): string[] {
  const start = new Date(startDateISO);
  // find first meeting day on/after start date with given weekday
  while (start.getDay() !== weekday) {
    start.setDate(start.getDate() + 1);
  }
  const end = new Date(start);
  end.setMonth(end.getMonth() + months);
  const weeks: string[] = [];
  const d = new Date(start);
  while (d < end) {
    weeks.push(d.toISOString().substring(0, 10));
    d.setDate(d.getDate() + 7);
  }
  return weeks;
}

function selectParticipants(
  needed: number,
  type: AssignmentType,
  participants: Participant[],
  stats: Map<string, PersonStats>,
  weekIndex: number,
  constraints: GenerationConstraints
): string[] {
  const eligible = participants.filter(p => p.active !== false && (!type.maleOnly || p.gender === 'M'));

  // Score participants: lower totalAssigned preferred, farther since same type preferred.
  const scored = eligible.map(p => {
    const st = stats.get(p.id) || { totalAssigned: 0, lastWeekForType: {} };
    const last = st.lastWeekForType[type.code];
    const weeksSince = last === undefined ? 999 : weekIndex - last;
    let score = st.totalAssigned * 10 - weeksSince; // fewer total, larger weeksSince => lower score
    // Penalize if violates minWeeksBetweenSameTypeForPerson
    if (constraints.minWeeksBetweenSameTypeForPerson && weeksSince < constraints.minWeeksBetweenSameTypeForPerson) {
      score += 1000; // push to end
    }
    return { p, score, weeksSince };
  });
  scored.sort((a, b) => a.score - b.score); // ascending

  const chosen: Participant[] = [];
  for (const item of scored) {
    if (chosen.length >= needed) break;
    // Avoid selecting same person twice in a two-person part
    if (chosen.some(c => c.id === item.p.id)) continue;
    chosen.push(item.p);
  }
  return chosen.map(c => c.id);
}

export function generateSchedule(options: GenerationOptions): GenerationResult {
  const { participants, constraints = {}, weeks } = options;
  const stats = new Map<string, PersonStats>();
  participants.forEach(p => stats.set(p.id, { totalAssigned: 0, lastWeekForType: {} }));

  const result: ScheduledPart[] = [];
  const warnings: string[] = [];

  // Helper para generar IDs únicos basados en contenido
  function generatePartId(weekDate: string, typeCode: string): string {
    return `${weekDate}_${typeCode}`;
  }

  weeks.forEach((weekDate, weekIdx) => {
    // Define skeleton parts for a typical week (can be adapted later with custom UI):
    const typeCodesSequence = [
      'PRESIDENTE', 'ORACION_INICIAL',
      'DISCURSO_TESOROS_1', 'PERLAS', 'LECTURA',
      // variable training parts (we ensure at least 3 - choose a default set for now)
      'EMP_CONV', 'REV', 'DISC', 'DISCURSO_MM',
      // Vida Cristiana variable optional ones (we include none by default here)
      'ESTUDIO', 'ORACION_FINAL'
    ];

    for (const code of typeCodesSequence) {
      const type = getAssignmentType(code);
      if (!type) { warnings.push(`Tipo desconocido ${code}`); continue; }

      const needed = type.maxParticipants; // assume max for two-person parts by default
      const participantIds = selectParticipants(needed, type, participants, stats, weekIdx, constraints);
      if (participantIds.length < needed) {
        warnings.push(`Semana ${weekDate}: No suficientes participantes para ${type.name}`);
      }
      // Update stats
      participantIds.forEach(id => {
        const st = stats.get(id)!;
        st.totalAssigned += 1;
        st.lastWeekForType[type.code] = weekIdx;
      });

      result.push({ 
        id: generatePartId(weekDate, type.code), 
        typeCode: type.code, 
        weekDate, 
        participantIds 
      });
    }
  });

  return { parts: result, warnings };
}

export function debugPrint(result: GenerationResult, participants: Participant[]) {
  const name = (id: string) => {
    const p = participants.find(p => p.id === id);
    return p ? `${p.firstName} ${p.lastName}` : id;
  };
  for (const part of result.parts) {
    console.log(part.weekDate, part.typeCode, part.participantIds.map(name).join(', '));
  }
  if (result.warnings.length) {
    console.log('WARNINGS:');
    result.warnings.forEach(w => console.log('-', w));
  }
}

export { buildWeeks };
