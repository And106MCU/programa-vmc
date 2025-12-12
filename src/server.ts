import express, { Request, Response } from 'express';
import cors from 'cors';
import path from 'path';
import { exec } from 'child_process';
import { promisify } from 'util';
import { ASSIGNMENT_TYPES } from './domain/assignmentTypes';
import { buildWeeks, generateSchedule } from './domain/scheduler';
import { Participant, SavedMonth, WeekGroup, ScheduledPart } from './domain/types';
import { loadParticipants, saveParticipants, loadWeekConfigs, saveWeekConfigs, VariableWeekConfig } from './data/storage';
import { loadMonths, saveMonths, addOrUpdateMonth, deleteMonth, getMonth, deleteWeek } from './data/scheduleStorage';

const execAsync = promisify(exec);

const app = express();

// Configuración mejorada de CORS y middleware
app.use(cors({
  origin: ['http://localhost:3000', 'http://127.0.0.1:3000'],
  credentials: true
}));
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));

// Middleware de timeout para evitar requests colgados
app.use((req: Request, res: Response, next) => {
  // Timeout más largo para el scraper de JW.org
  if (req.path === '/api/generate-from-jw') {
    req.setTimeout(180000); // 3 minutos para scraping
    res.setTimeout(180000);
  } else {
    req.setTimeout(30000); // 30 segundos para otras rutas
    res.setTimeout(30000);
  }
  next();
});

// Middleware de logging para debug
app.use((req: Request, res: Response, next) => {
  console.log(`${new Date().toISOString()} ${req.method} ${req.path}`);
  next();
});

let participants: Participant[] = [];

// memoria simple
let weekConfigs: Record<string, VariableWeekConfig> = {};

// Cargar datos al iniciar
async function loadData() {
  try {
    participants = await loadParticipants();
    weekConfigs = await loadWeekConfigs();
    console.log('Datos cargados:', participants.length, 'participantes,', Object.keys(weekConfigs).length, 'semanas configuradas');
  } catch (error) {
    console.error('Error cargando datos:', error);
  }
}

// Inicializar datos
loadData();

app.get('/api/assignment-types', (_req: Request, res: Response) => {
  try {
    res.json(ASSIGNMENT_TYPES);
  } catch (error) {
    console.error('Error en assignment-types:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

app.get('/api/participants', (_req: Request, res: Response) => {
  try {
    const participantsWithNames = participants.map(p => ({ 
      ...p, 
      name: p.firstName + ' ' + p.lastName 
    }));
    res.json(participantsWithNames);
  } catch (error) {
    console.error('Error en participants:', error);
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

app.post('/api/participants', async (req: Request, res: Response) => {
  const body = req.body as { firstName: string; lastName: string; gender: 'M' | 'F'; active?: boolean; privilege?: 'Anciano' | 'Siervo Ministerial' };
  if (!body.firstName || !body.lastName) return res.status(400).json({ error: 'firstName y lastName requeridos' });
  
  // Validar que privilege solo se use para género masculino
  if (body.privilege && body.gender !== 'M') {
    return res.status(400).json({ error: 'El privilegio solo puede asignarse a participantes masculinos' });
  }
  
  const id = 'p' + (participants.length + 1);
  participants.push({ 
    id, 
    firstName: body.firstName, 
    lastName: body.lastName, 
    gender: body.gender,
    active: body.active !== false, // default true
    privilege: body.privilege
  });
  await saveParticipants(participants);
  res.status(201).json({ id });
});

app.put('/api/participants/:id', async (req: Request, res: Response) => {
  const id = req.params.id;
  const idx = participants.findIndex(p => p.id === id);
  if (idx === -1) return res.status(404).json({ error: 'No encontrado' });
  const body = req.body as Partial<Participant>;
  
  // Validar que privilege solo se use para género masculino
  const updatedGender = body.gender || participants[idx].gender;
  if (body.privilege && updatedGender !== 'M') {
    return res.status(400).json({ error: 'El privilegio solo puede asignarse a participantes masculinos' });
  }
  
  // Si cambia a femenino, eliminar privilege
  if (body.gender === 'F') {
    body.privilege = undefined;
  }
  
  participants[idx] = { ...participants[idx], ...body };
  await saveParticipants(participants);
  res.json({ ok: true });
});

app.delete('/api/participants/:id', async (req: Request, res: Response) => {
  const id = req.params.id;
  participants = participants.filter(p => p.id !== id);
  await saveParticipants(participants);
  res.json({ ok: true });
});

// Configuración variable por semana
app.post('/api/weeks/config', async (req: Request, res: Response) => {
  const cfg = req.body as VariableWeekConfig;
  if (!cfg.weekDate) return res.status(400).json({ error: 'weekDate requerido' });
  weekConfigs[cfg.weekDate] = cfg;
  await saveWeekConfigs(weekConfigs);
  res.json({ ok: true });
});

app.get('/api/weeks/config/:weekDate', (req: Request, res: Response) => {
  const { weekDate } = req.params;
  res.json(weekConfigs[weekDate] || null);
});

app.post('/api/generate', (req: Request, res: Response) => {
  try {
    const { startDate, weekday, months } = req.body as { startDate: string; weekday: number; months: number };
    
    // Validaciones básicas
    if (!startDate || weekday === undefined || !months) {
      return res.status(400).json({ error: 'Parámetros requeridos: startDate, weekday, months' });
    }
    
    console.log('Generando programa para:', { startDate, weekday, months });
    
    const weeks = buildWeeks(startDate, weekday, months);
    const result = generateSchedule({ 
      weeks, 
      availableTypes: ASSIGNMENT_TYPES, 
      participants, 
      history: [], 
      constraints: { minWeeksBetweenSameTypeForPerson: 3 } 
    });
    
    console.log('Programa generado:', result.parts.length, 'partes');
    res.json({ ...result, weekConfigs: weeks.map(w => weekConfigs[w] || null) });
  } catch (error) {
    console.error('Error generando programa:', error);
    res.status(500).json({ error: 'Error generando programa', details: error });
  }
});

// Endpoint para actualizar asignaciones manuales
app.post('/api/assignments/update', (req: Request, res: Response) => {
  try {
    const { partId, participantIndex, participantId } = req.body as { partId: string; participantIndex: number; participantId: string };
    console.log('Actualizando asignación:', { partId, participantIndex, participantId });
    // Por ahora solo guardamos en memoria, en producción se persistiría en BD
    res.json({ ok: true, partId, participantIndex, participantId });
  } catch (error) {
    console.error('Error actualizando asignación:', error);
    res.status(500).json({ error: 'Error actualizando asignación' });
  }
});

// Endpoint para actualizar cumplimiento de una parte
app.put('/api/parts/:partId/fulfillment', (req: Request, res: Response) => {
  try {
    const { partId } = req.params;
    const { fulfilled, notes, monthId, weekDate } = req.body as { 
      fulfilled?: boolean; 
      notes?: string;
      monthId: string;
      weekDate: string;
    };
    
    // Cargar meses y buscar la parte
    const months = loadMonths();
    const month = months.find((m: SavedMonth) => m.id === monthId);
    
    if (!month) {
      return res.status(404).json({ error: 'Mes no encontrado' });
    }
    
    const week = month.weeks.find((w: WeekGroup) => w.weekDate === weekDate);
    if (!week) {
      return res.status(404).json({ error: 'Semana no encontrada' });
    }
    
    const part = week.parts.find((p: ScheduledPart) => p.id === partId);
    if (!part) {
      return res.status(404).json({ error: 'Parte no encontrada' });
    }
    
    // Actualizar campos
    if (fulfilled !== undefined) {
      part.fulfilled = fulfilled;
    }
    if (notes !== undefined) {
      part.notes = notes;
    }
    
    // Guardar cambios
    saveMonths(months);
    
    res.json({ ok: true, part });
  } catch (error) {
    console.error('Error actualizando cumplimiento:', error);
    res.status(500).json({ error: 'Error actualizando cumplimiento' });
  }
});

// Endpoint para configurar semana especial
app.put('/api/weeks/:monthId/:weekDate/special', (req: Request, res: Response) => {
  try {
    const { monthId, weekDate } = req.params;
    const { specialWeek } = req.body as { 
      specialWeek: { 
        type: string; 
        discourseTitle?: string; 
        superintendentName?: string;
      } | null 
    };
    
    const months = loadMonths();
    const month = months.find((m: SavedMonth) => m.id === monthId);
    
    if (!month) {
      return res.status(404).json({ error: 'Mes no encontrado' });
    }
    
    const week = month.weeks.find((w: WeekGroup) => w.weekDate === weekDate);
    if (!week) {
      return res.status(404).json({ error: 'Semana no encontrada' });
    }
    
    // Actualizar configuración de semana especial
    if (specialWeek && specialWeek.type !== 'normal') {
      week.specialWeek = specialWeek as any;
    } else {
      delete week.specialWeek;
    }
    
    saveMonths(months);
    
    res.json({ ok: true, week });
  } catch (error) {
    console.error('Error configurando semana especial:', error);
    res.status(500).json({ error: 'Error configurando semana especial' });
  }
});

// Endpoint para obtener datos de JW.org
app.get('/api/jw-scraper/:mes/:año/:weekday?', async (req: Request, res: Response) => {
  try {
    const mes = parseInt(req.params.mes, 10);
    const año = parseInt(req.params.año, 10);
    const weekday = req.params.weekday ? parseInt(req.params.weekday, 10) : 3;
    
    if (isNaN(mes) || isNaN(año) || mes < 0 || mes > 11 || weekday < 0 || weekday > 6) {
      return res.status(400).json({ error: 'Parámetros inválidos. Mes debe ser 0-11, año debe ser válido, weekday 0-6.' });
    }
    
    console.log(`Obteniendo datos de JW.org para mes ${mes}, año ${año}, día ${weekday}`);
    
    // Ejecutar script Python
    const pythonCommand = process.platform === 'win32' ? 'python' : 'python3';
    const { stdout, stderr } = await execAsync(`${pythonCommand} src/scraper/jw_scraper.py ${mes} ${año} ${weekday}`);
    
    if (stderr && !stderr.includes('DeprecationWarning')) {
      console.warn('Advertencias del scraper:', stderr);
    }
    
    const data = JSON.parse(stdout);
    res.json(data);
    
  } catch (error: any) {
    console.error('Error ejecutando scraper:', error);
    res.status(500).json({ 
      error: 'Error obteniendo datos de JW.org', 
      details: error.message,
      hint: 'Asegúrate de tener Python instalado y las dependencias: pip install -r requirements.txt'
    });
  }
});

// Endpoint para generar programa automáticamente desde JW.org
app.post('/api/generate-from-jw', async (req: Request, res: Response) => {
  try {
    const { fechaInicio, fechaFin } = req.body as { fechaInicio: string; fechaFin: string };
    
    if (!fechaInicio || !fechaFin) {
      return res.status(400).json({ error: 'Parámetros requeridos: fechaInicio (YYYY-MM-DD), fechaFin (YYYY-MM-DD)' });
    }
    
    console.log(`Generando programa desde JW.org: ${fechaInicio} a ${fechaFin}`);
    
    // Obtener datos de JW.org
    const pythonCommand = process.platform === 'win32' ? 'python' : 'python3';
    const { stdout } = await execAsync(`${pythonCommand} src/scraper/jw_scraper.py "${fechaInicio}" "${fechaFin}"`);
    const semanasJW = JSON.parse(stdout);
    
    if (semanasJW.error) {
      return res.status(400).json({ error: semanasJW.error });
    }
    
    // Convertir a formato del scheduler
    const parts: any[] = [];
    let partIdCounter = 1;
    
    semanasJW.forEach((semana: any) => {
      semana.partes.forEach((parte: any) => {
        // Construir metadata combinando lo que viene del Python con datos adicionales
        const metadata: any = {
          ...parte.metadata, // Copiar primero todo el metadata del Python
          source: 'jw.org'
        };
        
        // Si no hay titulo_completo en metadata, usar el name de la parte
        if (!metadata.titulo_completo && parte.name) {
          metadata.name = parte.name;
        } else if (metadata.titulo_completo) {
          // Si hay titulo_completo, usarlo como name también
          metadata.name = metadata.titulo_completo;
        }
        
        // Mantener duracion en raíz del metadata si no existe
        if (!metadata.duracion && parte.duracion) {
          metadata.duracion = parte.duracion;
        }
        
        // Agregar tema de la semana si existe
        if (semana.tema) {
          metadata.tema = semana.tema;
        }
        
        // Agregar lectura bíblica de la semana si existe
        if (semana.lectura) {
          metadata.lectura = semana.lectura;
        }
        
        const partData: any = {
          id: `part${partIdCounter++}`,
          typeCode: parte.typeCode,
          weekDate: semana.weekDate,
          participantIds: new Array(parte.maxParticipants || parte.minParticipants || 0).fill(''),
          metadata
        };
        
        parts.push(partData);
      });
    });
    
    console.log('Programa generado:', parts.length, 'partes de', semanasJW.length, 'semanas');
    
    // DEBUG: Ver si las semanas tienen lectura
    semanasJW.forEach((s: any, i: number) => {
      console.log(`Semana ${i}: weekDate=${s.weekDate}, lectura=${s.lectura}`);
    });
    
    res.json({ parts, warnings: [], source: 'jw.org', semanas: semanasJW });
    
  } catch (error: any) {
    console.error('Error generando programa desde JW.org:', error);
    res.status(500).json({ 
      error: 'Error generando programa desde JW.org', 
      details: error.message 
    });
  }
});

// Endpoints para guardar/cargar meses y semanas

app.get('/api/months', (req: Request, res: Response) => {
  try {
    const months = loadMonths();
    res.json(months);
  } catch (error: any) {
    res.status(500).json({ error: 'Error cargando meses guardados', details: error.message });
  }
});

app.get('/api/months/:id', (req: Request, res: Response) => {
  try {
    const month = getMonth(req.params.id);
    if (!month) {
      return res.status(404).json({ error: 'Mes no encontrado' });
    }
    res.json(month);
  } catch (error: any) {
    res.status(500).json({ error: 'Error cargando mes', details: error.message });
  }
});

app.post('/api/months/save', (req: Request, res: Response) => {
  try {
    const { parts } = req.body;
    
    if (!parts || !Array.isArray(parts)) {
      return res.status(400).json({ error: 'Se requiere array de parts' });
    }
    
    // Agrupar partes por semana
    const partsGroupedByWeek: { [weekDate: string]: any[] } = {};
    parts.forEach((part: any) => {
      if (!partsGroupedByWeek[part.weekDate]) {
        partsGroupedByWeek[part.weekDate] = [];
      }
      partsGroupedByWeek[part.weekDate].push(part);
    });
    
    // Filtrar semanas según las reglas:
    // 1. Si tiene al menos una asignación, se guarda/sobreescribe
    // 2. Si no tiene asignaciones, solo se guarda si no existe previamente
    const existingMonths = loadMonths();
    const existingWeeks = new Set<string>();
    
    existingMonths.forEach(month => {
      month.weeks.forEach(week => {
        existingWeeks.add(week.weekDate);
      });
    });
    
    const weeksToSave: string[] = [];
    const weeksSkipped: string[] = [];
    
    Object.keys(partsGroupedByWeek).forEach(weekDate => {
      const weekParts = partsGroupedByWeek[weekDate];
      
      // Verificar si la semana tiene al menos una asignación
      const hasAssignments = weekParts.some((part: any) => 
        part.participantIds && part.participantIds.some((id: string) => id && id.trim() !== '')
      );
      
      // Verificar si la semana tiene configuración especial (no normal)
      const hasSpecialConfig = weekParts.some((part: any) => 
        part.specialWeek && part.specialWeek.type && part.specialWeek.type !== 'normal'
      );
      
      if (hasAssignments || hasSpecialConfig) {
        // Tiene asignaciones o es semana especial, siempre guardar/sobreescribir
        weeksToSave.push(weekDate);
      } else if (!existingWeeks.has(weekDate)) {
        // No tiene asignaciones pero no existe previamente, guardar
        weeksToSave.push(weekDate);
      } else {
        // No tiene asignaciones y ya existe, omitir
        weeksSkipped.push(weekDate);
      }
    });
    
    // Agrupar semanas a guardar por mes
    const weekDates = weeksToSave.sort();
    const monthsMap: { [key: string]: SavedMonth } = {};
    
    weekDates.forEach(weekDate => {
      const date = new Date(weekDate);
      
      // Calcular el mes basándose en el jueves de la semana (estándar ISO)
      // O usar el día medio de la semana para determinar a qué mes pertenece
      const midWeekDate = new Date(date);
      midWeekDate.setDate(date.getDate() + 3); // Jueves de la semana
      
      const year = midWeekDate.getFullYear();
      const month = midWeekDate.getMonth();
      const monthKey = `${year}-${String(month).padStart(2, '0')}`;
      
      // Cargar mes existente o crear nuevo
      let monthData = existingMonths.find(m => m.id === monthKey);
      if (!monthData) {
        const monthNames = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 
                           'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
        monthData = {
          id: monthKey,
          year,
          month,
          monthName: `${monthNames[month]} ${year}`,
          weeks: []
        };
      } else {
        // Crear copia para no modificar el original
        monthData = { ...monthData, weeks: [...monthData.weeks] };
      }
      
      if (!monthsMap[monthKey]) {
        monthsMap[monthKey] = monthData;
      }
      
      // Calcular rango de fecha de la semana
      const endDate = new Date(date);
      endDate.setDate(endDate.getDate() + 6);
      const monthNamesShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 
                               'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const dateRange = `${monthNamesShort[date.getMonth()]} ${String(date.getDate()).padStart(2, '0')}-${String(endDate.getDate()).padStart(2, '0')}`;
      
      // Eliminar semana existente si la hay (para sobreescribir)
      monthsMap[monthKey].weeks = monthsMap[monthKey].weeks.filter(w => w.weekDate !== weekDate);
      
      // Extraer configuración de semana especial de las partes
      const weekPartsData = partsGroupedByWeek[weekDate];
      const specialWeekConfig = weekPartsData.find((p: any) => p.specialWeek)?.specialWeek || null;
      
      // Limpiar specialWeek de las partes individuales
      const cleanedParts = weekPartsData.map((p: any) => {
        const { specialWeek, ...rest } = p;
        return rest;
      });
      
      // Obtener lectura bíblica de la primera parte que la tenga
      const lecturaData = weekPartsData.find((p: any) => p.metadata?.lectura)?.metadata?.lectura || null;
      
      // Agregar nueva semana con specialWeek a nivel de semana
      const newWeek: any = {
        weekDate,
        dateRange,
        parts: cleanedParts
      };
      
      // Agregar lectura si existe
      if (lecturaData) {
        newWeek.lectura = lecturaData;
      }
      
      // Solo agregar specialWeek si existe y no es 'normal'
      if (specialWeekConfig && specialWeekConfig.type && specialWeekConfig.type !== 'normal') {
        newWeek.specialWeek = specialWeekConfig;
      }
      
      monthsMap[monthKey].weeks.push(newWeek);
    });
    
    // Guardar cada mes actualizado
    const savedMonths: SavedMonth[] = [];
    Object.values(monthsMap).forEach(month => {
      addOrUpdateMonth(month);
      savedMonths.push(month);
    });
    
    const message = weeksSkipped.length > 0 
      ? `${weeksToSave.length} semana(s) guardada(s). ${weeksSkipped.length} semana(s) sin asignaciones omitidas (ya existían).`
      : `${weeksToSave.length} semana(s) guardada(s) exitosamente.`;
    
    res.status(201).json({ 
      success: true, 
      months: savedMonths, 
      weeksSaved: weeksToSave.length,
      weeksSkipped: weeksSkipped.length,
      message 
    });
  } catch (error: any) {
    console.error('Error guardando meses:', error);
    res.status(500).json({ error: 'Error guardando meses', details: error.message });
  }
});

app.delete('/api/months/:id', (req: Request, res: Response) => {
  try {
    deleteMonth(req.params.id);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: 'Error eliminando mes', details: error.message });
  }
});

app.delete('/api/months/:monthId/weeks/:weekDate', (req: Request, res: Response) => {
  try {
    deleteWeek(req.params.monthId, req.params.weekDate);
    res.json({ success: true });
  } catch (error: any) {
    res.status(500).json({ error: 'Error eliminando semana', details: error.message });
  }
});

// Manejar rutas API no encontradas (404) antes del middleware estático
app.use('/api/*', (req: Request, res: Response) => {
  res.status(404).json({ error: 'Ruta API no encontrada', path: req.path });
});

// Determinar rutas base según el entorno
const BASE_DIR = process.env.DATA_PATH || process.cwd();
const FRONTEND_DIR = path.join(BASE_DIR, 'src', 'frontend');
const PNG_DIR = path.join(BASE_DIR, 'src', 'png');
const PDF_DIR = path.join(BASE_DIR, 'src', 'PDF');

console.log('Servidor usando:');
console.log('- Base:', BASE_DIR);
console.log('- Frontend:', FRONTEND_DIR);

// Ruta explícita para la página principal
app.get('/', (_req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.sendFile('index.html', { root: FRONTEND_DIR });
});

// Servir imágenes PNG desde src/png
app.use('/png', express.static(PNG_DIR));

// Servir archivos PDF desde src/PDF
app.use('/PDF', express.static(PDF_DIR));

// Servir frontend simple con configuración explícita de Content-Type
app.use('/', express.static(FRONTEND_DIR, {
  setHeaders: (res, filePath) => {
    if (filePath.endsWith('.html')) {
      res.setHeader('Content-Type', 'text/html; charset=utf-8');
    } else if (filePath.endsWith('.css')) {
      res.setHeader('Content-Type', 'text/css; charset=utf-8');
    } else if (filePath.endsWith('.js')) {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    }
  }
}));

// Manejo de errores global
app.use((error: any, req: Request, res: Response, next: any) => {
  console.error('Error global:', error);
  if (!res.headersSent) {
    res.status(500).json({ error: 'Error interno del servidor' });
  }
});

const PORT = process.env.PORT || 3000;

// Manejar cierre graceful
process.on('SIGTERM', () => {
  console.log('Cerrando servidor...');
  process.exit(0);
});

process.on('SIGINT', () => {
  console.log('Cerrando servidor...');
  process.exit(0);
});

const server = app.listen(PORT, () => {
  console.log('Servidor escuchando en puerto', PORT);
  console.log('URLs disponibles:');
  console.log(`- Principal: http://localhost:${PORT}`);
  console.log(`- Participantes: http://localhost:${PORT}/participantes.html`);
});

// Configurar timeouts del servidor
server.timeout = 30000; // 30 segundos
server.keepAliveTimeout = 65000; // 65 segundos
