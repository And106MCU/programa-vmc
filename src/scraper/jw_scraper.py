# -*- coding: utf-8 -*-
import sys
import io

# Forzar UTF-8 en stdout para Windows
if sys.platform == 'win32':
    sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8')
    sys.stderr = io.TextIOWrapper(sys.stderr.buffer, encoding='utf-8')

"""
Script para obtener información de programas de Vida y Ministerio desde JW.org
"""
from bs4 import BeautifulSoup
import requests 
import re
import json
from urllib.parse import urljoin
from datetime import datetime, timedelta
from mapper import mapear_tipo_asignacion
from concurrent.futures import ThreadPoolExecutor, as_completed

headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9",
    "Accept-Encoding": "gzip, deflate, br",
    "Accept-Charset": "utf-8",
    "Cache-Control": "no-cache",
    "Connection": "keep-alive"
}

# Sesión reutilizable para mejorar performance
session = requests.Session()
session.headers.update(headers)

def get_lista_meses(año):
    """Obtiene la lista de enlaces a los meses del año especificado"""
    url = f"https://wol.jw.org/es/wol/library/r4/lp-s/biblioteca/gu%C3%ADa-de-actividades/gu%C3%ADa-de-actividades-{año}"
    
    try:
        response = session.get(url, timeout=10)
        if response.encoding != 'utf-8':
            response.encoding = 'utf-8'
        if response.status_code == 200:
            soup = BeautifulSoup(response.content.decode('utf-8'), 'html.parser')
            h_tags = soup.find_all("a", class_=re.compile(r"(cardContainer)"))
            meses = []
            for h in h_tags:
                link = h.get('href')
                if link:
                    meses.append(urljoin(url, link))
            return meses
    except requests.RequestException as e:
        print(f"Error obteniendo meses: {e}", file=sys.stderr)
        return []

def get_semanas_mes(url_mes):
    """Obtiene las semanas de un mes específico"""
    try:
        response = session.get(url_mes, timeout=15)
        if response.encoding != 'utf-8':
            response.encoding = 'utf-8'
        if response.status_code == 200:
            soup = BeautifulSoup(response.content.decode('utf-8'), 'html.parser')
            h_tags = soup.find_all("a", class_=re.compile(r"(cardContainer)"))
            semanas = []
            for h in h_tags:
                card_text = h.text.strip()
                link = h.get('href')
                # Filtrar solo las que empiezan con fecha (número)
                if re.match(r'^\d', card_text) and link:
                    # Extraer fecha - puede ser "6-12 de enero" o "26 de enero a 1 de febrero"
                    # Intentar primero formato simple "6-12 de enero"
                    fecha_match = re.search(r'(\d+)-(\d+)\s+de\s+(\w+)', card_text)
                    if fecha_match:
                        dia_inicio = fecha_match.group(1)
                        mes_nombre = fecha_match.group(3)
                        semanas.append({
                            'titulo': card_text,
                            'url': urljoin(url_mes, link),
                            'dia_inicio': dia_inicio,
                            'mes': mes_nombre
                        })
                    else:
                        # Intentar formato cruzado "26 de enero a 1 de febrero"
                        fecha_match_cruzado = re.search(r'(\d+)\s+de\s+(\w+)\s+a\s+(\d+)\s+de\s+(\w+)', card_text)
                        if fecha_match_cruzado:
                            dia_inicio = fecha_match_cruzado.group(1)
                            mes_nombre = fecha_match_cruzado.group(2)  # Usar el primer mes
                            semanas.append({
                                'titulo': card_text,
                                'url': urljoin(url_mes, link),
                                'dia_inicio': dia_inicio,
                                'mes': mes_nombre
                            })
            return semanas
    except requests.RequestException as e:
        print(f"Error obteniendo semanas: {e}", file=sys.stderr)
        return []

def extraer_canciones(soup):
    """
    Extrae los números de las canciones (inicial, intermedia y final) de la página
    
    Args:
        soup: Objeto BeautifulSoup con el HTML de la página
    
    Returns:
        dict con las canciones: {'inicial': numero, 'intermedia': numero, 'final': numero}
    """
    canciones = {
        'inicial': None,
        'intermedia': None,
        'final': None
    }
    
    try:
        # Buscar todos los h3
        all_h3 = soup.find_all('h3')
        
        canciones_encontradas = []
        
        for h3 in all_h3:
            texto = h3.text.strip()
            # Buscar patrón "Canción XXX"
            cancion_match = re.search(r'Canción\s+(\d{1,3})', texto, re.IGNORECASE)
            
            if cancion_match:
                numero = cancion_match.group(1)
                # Determinar el tipo según contexto
                texto_lower = texto.lower()
                
                # La primera canción suele estar con "oración" y "palabras de introducción"
                if 'palabras de introducción' in texto_lower or 'introducción' in texto_lower:
                    if not canciones['inicial']:
                        canciones['inicial'] = numero
                # La última canción suele estar con "palabras de conclusión"
                elif 'conclusión' in texto_lower or 'palabras de conclusión' in texto_lower:
                    canciones['final'] = numero
                # Canción intermedia (generalmente sola, sin texto adicional)
                elif len(texto.split()) <= 3:  # "Canción XX" o similar
                    if not canciones['intermedia']:
                        canciones['intermedia'] = numero
                else:
                    # Fallback: agregar a la lista
                    canciones_encontradas.append(numero)
        
        # Si no se identificaron por contexto, asignar por orden
        if not canciones['inicial'] and len(canciones_encontradas) > 0:
            canciones['inicial'] = canciones_encontradas[0]
        if not canciones['intermedia'] and len(canciones_encontradas) > 1:
            canciones['intermedia'] = canciones_encontradas[1]
        if not canciones['final'] and len(canciones_encontradas) > 2:
            canciones['final'] = canciones_encontradas[2]
        
    except Exception as e:
        print(f"Error extrayendo canciones: {e}", file=sys.stderr)
    
    return canciones

def extraer_tema_semana(soup):
    """
    Extrae el tema de la semana
    
    Args:
        soup: Objeto BeautifulSoup con el HTML de la página
    
    Returns:
        str con el tema de la semana o None si no se encuentra
    """
    try:
        # Método 1: Buscar el <p> con clase "themeScrp" (contiene el tema de la semana)
        tema_p = soup.find('p', class_='themeScrp')
        if tema_p:
            return tema_p.text.strip()
        
        # Método 2: Buscar si hay un pipe "|" en el h1
        h1 = soup.find('h1')
        if h1:
            texto_h1 = h1.text.strip()
            if '|' in texto_h1:
                partes = texto_h1.split('|')
                if len(partes) > 1:
                    return partes[1].strip()
        
        # Método 3: Buscar en meta tags
        meta_description = soup.find('meta', attrs={'name': 'description'})
        if meta_description and meta_description.get('content'):
            content = meta_description.get('content').strip()
            if len(content) < 150:
                return content
            
    except Exception as e:
        print(f"Error extrayendo tema: {e}", file=sys.stderr)
    
    return None


def extraer_textos_base(soup):
    """
    Extrae el texto base de lectura bíblica (ej: 'ISAÍAS 17-20' o 'ISAÍAS 28, 29')
    que aparece en el h2 con clase du-fontSize--base
    """
    try:
        # Método 1: Buscar h2 con clase específica que contiene el texto base
        h2_candidates = soup.find_all('h2', class_=lambda c: c and 'du-fontSize--base' in c)
        for h2 in h2_candidates:
            # Obtener TODO el texto del h2 con separador de espacio
            # Esto maneja casos como "ISAÍAS 28, 29" donde hay múltiples <strong>
            text = h2.get_text(separator=' ', strip=True)
            # Limpiar caracteres especiales y espacios múltiples
            text = ' '.join(text.split())
            # Verificar que parece ser una referencia bíblica (contiene números)
            if text and any(c.isdigit() for c in text):
                return text
        
        # Método 2: Buscar por ID p2
        h2_p2 = soup.find('h2', id='p2')
        if h2_p2:
            text = h2_p2.get_text(separator=' ', strip=True)
            text = ' '.join(text.split())
            if text and any(c.isdigit() for c in text):
                return text
        
        # Método 3: Buscar cualquier h2 con strong que tenga referencia bíblica
        for h2 in soup.find_all('h2'):
            text = h2.get_text(separator=' ', strip=True)
            text = ' '.join(text.split())
            # Patrones típicos: "ISAÍAS 17-20", "GÉNESIS 1-3", etc.
            if text and any(c.isdigit() for c in text) and len(text) < 50:
                # Evitar títulos largos
                if 'TESOROS' not in text.upper() and 'MINISTERIO' not in text.upper():
                    return text
        
        return None
    except Exception as e:
        print(f"Error extrayendo textos base: {e}", file=sys.stderr)
        return None

def extraer_info_adicional(h3_element):
    """
    Extrae información adicional del DIV siguiente a un H3
    (duración, referencias bíblicas, menciones de VIDEO, etc.)
    """
    info = {
        'duracion': None,
        'referencia': None,
        'info_extra': None,
        'tiene_video': False
    }
    
    try:
        # Buscar el DIV siguiente
        next_div = h3_element.find_next_sibling('div')
        if not next_div:
            return info
        
        # Obtener todo el texto del div
        div_text = next_div.get_text(separator=' ', strip=True)
        
        # Extraer duración si está en el div
        duracion_match = re.search(r'\((\d+)\s*min[s]?\.?\)', div_text)
        if duracion_match:
            info['duracion'] = int(duracion_match.group(1))
        
        # Buscar referencia bíblica y lección (para Lectura de la Biblia)
        # Ejemplo: "Sl 132:1-18 (th lección 2)"
        ref_match = re.search(r'([A-Za-z]{2,3}\s+\d+[:\d\-,\s]*\([^)]+\))', div_text)
        if ref_match:
            info['referencia'] = ref_match.group(1).strip()
        
        # Buscar mención de VIDEO
        if 'VIDEO' in div_text.upper():
            info['tiene_video'] = True
        
        # Para partes con "Análisis con el auditorio", solo guardar eso + VIDEO si aplica
        first_p = next_div.find('p')
        if first_p:
            p_text = first_p.get_text(separator=' ', strip=True)
            # Remover la duración del texto
            p_text_clean = re.sub(r'\(\d+\s*min[s]?\.?\)', '', p_text).strip()
            
            # Si contiene "Análisis con el auditorio", solo guardar esa parte + VIDEO
            if 'Análisis con el auditorio' in p_text_clean:
                resultado = 'Análisis con el auditorio.'
                if info['tiene_video']:
                    resultado += ' Ponga el VIDEO'
                info['info_extra'] = resultado
            else:
                # Para las demás partes (Seamos mejores maestros, etc.), guardar el texto
                p_text_clean = re.sub(r'\s+', ' ', p_text_clean)
                if p_text_clean and len(p_text_clean) > 5:
                    # Si el texto es muy largo (más de 100 caracteres), tomar solo la primera oración
                    if len(p_text_clean) > 100:
                        # Buscar el primer punto seguido de espacio o fin de texto
                        primer_punto = re.search(r'^[^.]*\.', p_text_clean)
                        if primer_punto:
                            p_text_clean = primer_punto.group(0).strip()
                    info['info_extra'] = p_text_clean
    
    except Exception as e:
        print(f"Error extrayendo info adicional: {e}", file=sys.stderr)
    
    return info

def extraer_partes_semana(url_semana):
    """Extrae las partes del programa de una semana específica, incluyendo canciones y tema"""
    try:
        response = session.get(url_semana, timeout=30)  # Aumentar timeout a 30 segundos
        if response.encoding != 'utf-8':
            response.encoding = 'utf-8'
        if response.status_code == 200:
            soup = BeautifulSoup(response.content.decode('utf-8'), 'html.parser')
            
            # Extraer textos base de la reunión
            lectura = extraer_textos_base(soup)

            # Extraer partes de la reunión
            partes = []
            
            # Extraer canciones
            canciones = extraer_canciones(soup)
            
            # Extraer tema
            tema = extraer_tema_semana(soup)
            
            # Buscar todas las secciones h2 y h3
            sections = soup.find_all(['h2', 'h3'], class_=re.compile(r'du-color--'))
            
            seccion_actual = None
            
            for section in sections:
                texto = section.text.strip()
                
                # Identificar sección
                if 'TESOROS DE LA BIBLIA' in texto.upper():
                    seccion_actual = 'tesoros'
                elif 'SEAMOS MEJORES MAESTROS' in texto.upper() or 'SEAMOS MEJORES MINISTROS' in texto.upper():
                    seccion_actual = 'ministerio'
                elif 'NUESTRA VIDA CRISTIANA' in texto.upper():
                    seccion_actual = 'vida_cristiana'
                elif seccion_actual and section.name == 'h3':
                    # Es una parte dentro de una sección
                    
                    # Extraer información adicional del div siguiente
                    info_adicional = extraer_info_adicional(section)
                    
                    # Buscar el <strong> dentro del h3 para obtener el título limpio
                    strong = section.find('strong')
                    if strong:
                        titulo_limpio = strong.text.strip()
                    else:
                        titulo_limpio = texto
                    
                    # Remover números iniciales del título (ej: "1. Titulo" -> "Titulo")
                    titulo_sin_numero = re.sub(r'^\d+\.\s*', '', titulo_limpio).strip()
                    
                    if titulo_sin_numero:
                        # Mapear a tipo de asignación
                        tipo_info = mapear_tipo_asignacion(titulo_sin_numero, seccion_actual)
                        
                        # Agregar metadata adicional
                        if not tipo_info.get('metadata'):
                            tipo_info['metadata'] = {}
                        
                        tipo_info['metadata']['titulo_original'] = titulo_limpio
                        tipo_info['metadata']['titulo_completo'] = titulo_sin_numero
                        tipo_info['metadata']['duracion'] = info_adicional['duracion']
                        
                        if info_adicional['referencia']:
                            tipo_info['metadata']['referencia'] = info_adicional['referencia']
                        
                        if info_adicional['tiene_video']:
                            tipo_info['metadata']['tiene_video'] = True
                        
                        if info_adicional['info_extra']:
                            tipo_info['metadata']['info_adicional'] = info_adicional['info_extra']
                        
                        # Mantener compatibilidad con el campo duracion en raíz
                        tipo_info['duracion'] = info_adicional['duracion']
                        
                        partes.append(tipo_info)
            
            return {
                'partes': partes,
                'canciones': canciones,
                'tema': tema,
                'lectura': lectura
            }
            
    except requests.RequestException as e:
        print(f"Error extrayendo partes: {e}", file=sys.stderr)
        return {
            'partes': [],
            'canciones': {'inicial': None, 'intermedia': None, 'final': None},
            'tema': None
        }

def obtener_programa_mes(mes_index, año, dia_semana=0):
    """
    Obtiene el programa completo de un mes específico
    
    Args:
        mes_index: Índice del mes (0-11)
        año: Año
        dia_semana: Día de la semana (0=Lunes por defecto, se usa para calcular el inicio de semana)
    
    Returns:
        Lista de semanas con sus partes en formato compatible con el sistema
    """
    meses = get_lista_meses(año)
    if mes_index < 0 or mes_index >= len(meses):
        return {'error': 'Índice de mes inválido'}
    
    url_mes = meses[mes_index]
    semanas = get_semanas_mes(url_mes)
    
    # Mapa de nombres de meses en español a números
    meses_nombres = {
        'enero': 1, 'febrero': 2, 'marzo': 3, 'abril': 4,
        'mayo': 5, 'junio': 6, 'julio': 7, 'agosto': 8,
        'septiembre': 9, 'octubre': 10, 'noviembre': 11, 'diciembre': 12
    }
    
    resultado = []
    for semana in semanas:
        datos_semana = extraer_partes_semana(semana['url'])
        partes = datos_semana['partes']
        canciones = datos_semana['canciones']
        tema = datos_semana['tema']
        lectura = datos_semana['lectura']
        
        # Calcular fecha ISO usando el lunes de la semana
        try:
            mes_num = meses_nombres.get(semana['mes'].lower(), mes_index + 1)
            dia = int(semana['dia_inicio'])
            
            # Crear fecha y ajustar al lunes de esa semana (día 0)
            fecha_tentativa = datetime(año, mes_num, dia)
            dias_diferencia = (0 - fecha_tentativa.weekday()) % 7
            if dias_diferencia > 3:  # Si está muy adelante, retroceder
                dias_diferencia -= 7
            fecha_lunes = fecha_tentativa + timedelta(days=dias_diferencia)
            
            weekDate = fecha_lunes.strftime('%Y-%m-%d')
        except:
            # Fallback: usar mes_index
            weekDate = f"{año}-{mes_index + 1:02d}-01"
        
        # Agregar partes fijas (presidente, oraciones y canciones)
        partes_completas = [
            {
                'typeCode': 'PRESIDENTE',
                'name': 'Presidente',
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True,
                'requiresPrivilege': True
            },
            {
                'typeCode': 'CANCION_INICIAL',
                'name': 'Canción inicial',
                'minParticipants': 0,
                'maxParticipants': 0,
                'metadata': {
                    'numero': canciones['inicial']
                }
            },
            {
                'typeCode': 'ORACION_INICIAL',
                'name': 'Oración inicial',
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
        ] + partes + [
            {
                'typeCode': 'CANCION_FINAL',
                'name': 'Canción final',
                'minParticipants': 0,
                'maxParticipants': 0,
                'metadata': {
                    'numero': canciones['final']
                }
            },
            {
                'typeCode': 'ORACION_FINAL',
                'name': 'Oración final',
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
        ]
        
        # Insertar canción intermedia después de la sección "Tesoros de la Biblia"
        # Buscar el índice donde termina "Tesoros"
        idx_tesoros_fin = None
        for i, parte in enumerate(partes_completas):
            if parte.get('typeCode') in ['LECTURA']:
                idx_tesoros_fin = i + 1
                break
        
        if idx_tesoros_fin and canciones['intermedia']:
            partes_completas.insert(idx_tesoros_fin, {
                'typeCode': 'CANCION_INTERMEDIA',
                'name': 'Canción intermedia',
                'minParticipants': 0,
                'maxParticipants': 0,
                'metadata': {
                    'numero': canciones['intermedia']
                }
            })
        
        resultado.append({
            'weekDate': weekDate,
            'titulo': semana['titulo'],
            'url': semana['url'],
            'partes': partes_completas,
            'tema': tema,
            'canciones': canciones,
            'lectura': lectura
        })
    
    return resultado

if __name__ == '__main__':
    # Usar argumentos de línea de comandos
    # Formato: python jw_scraper.py <fecha_inicio> <fecha_fin>
    # Ejemplo: python jw_scraper.py "2025-01-01" "2025-03-31"
    
    if len(sys.argv) < 3:
        print(json.dumps({'error': 'Uso: python jw_scraper.py <fecha_inicio> <fecha_fin>'}, ensure_ascii=False))
        sys.exit(1)
    
    try:
        fecha_inicio = datetime.strptime(sys.argv[1], '%Y-%m-%d')
        fecha_fin = datetime.strptime(sys.argv[2], '%Y-%m-%d')
        
        if fecha_inicio > fecha_fin:
            print(json.dumps({'error': 'La fecha de inicio debe ser anterior a la fecha fin'}, ensure_ascii=False))
            sys.exit(1)
        
        # Recopilar todas las semanas en el rango
        todas_semanas = []
        
        # Determinar años y meses necesarios
        año_actual = fecha_inicio.year
        año_fin = fecha_fin.year
        
        print(f"Buscando programas desde {fecha_inicio.strftime('%Y-%m-%d')} hasta {fecha_fin.strftime('%Y-%m-%d')}", file=sys.stderr)
        
        # Función para procesar una semana con reintentos
        def procesar_semana(semana_data, max_reintentos=3):
            año, mes_index, semana = semana_data
            
            for intento in range(max_reintentos):
                try:
                    datos_semana = extraer_partes_semana(semana['url'])
                    partes = datos_semana['partes']
                    canciones = datos_semana['canciones']
                    tema = datos_semana['tema']
                    lectura = datos_semana.get('lectura')  # Obtener lectura bíblica
                    
                    # Verificar que se obtuvieron partes (no solo las fijas)
                    if len(partes) == 0:
                        if intento < max_reintentos - 1:
                            print(f"Reintentando semana {semana['titulo']} (intento {intento + 2})...", file=sys.stderr)
                            import time
                            time.sleep(1)  # Esperar 1 segundo antes de reintentar
                            continue
                        else:
                            print(f"ADVERTENCIA: No se pudieron obtener partes para {semana['titulo']} después de {max_reintentos} intentos", file=sys.stderr)
                    
                    meses_nombres = {
                        'enero': 1, 'febrero': 2, 'marzo': 3, 'abril': 4,
                        'mayo': 5, 'junio': 6, 'julio': 7, 'agosto': 8,
                        'septiembre': 9, 'octubre': 10, 'noviembre': 11, 'diciembre': 12
                    }
                    mes_num = meses_nombres.get(semana['mes'].lower(), mes_index + 1)
                    dia = int(semana['dia_inicio'])
                    fecha_semana = datetime(año, mes_num, dia)
                    
                    # Filtrar por rango
                    if fecha_semana < fecha_inicio or fecha_semana > fecha_fin:
                        return None
                    
                    # Calcular el lunes de esa semana (día 0, donde 0=Lunes)
                    dias_diferencia = (0 - fecha_semana.weekday()) % 7
                    if dias_diferencia > 3:  # Si está muy adelante, retroceder
                        dias_diferencia -= 7
                    fecha_lunes = fecha_semana + timedelta(days=dias_diferencia)
                    
                    weekDate = fecha_lunes.strftime('%Y-%m-%d')
                    
                    # Agregar partes fijas (presidente, oraciones y canciones)
                    partes_completas = [
                        {
                            'typeCode': 'PRESIDENTE',
                            'name': 'Presidente',
                            'minParticipants': 1,
                            'maxParticipants': 1,
                            'maleOnly': True,
                            'requiresPrivilege': True
                        },
                        {
                            'typeCode': 'CANCION_INICIAL',
                            'name': 'Canción inicial',
                            'minParticipants': 0,
                            'maxParticipants': 0,
                            'metadata': {
                                'numero': canciones['inicial']
                            }
                        },
                        {
                            'typeCode': 'ORACION_INICIAL',
                            'name': 'Oración inicial',
                            'minParticipants': 1,
                            'maxParticipants': 1,
                            'maleOnly': True
                        }
                    ] + partes + [
                        {
                            'typeCode': 'CANCION_FINAL',
                            'name': 'Canción final',
                            'minParticipants': 0,
                            'maxParticipants': 0,
                            'metadata': {
                                'numero': canciones['final']
                            }
                        },
                        {
                            'typeCode': 'ORACION_FINAL',
                            'name': 'Oración final',
                            'minParticipants': 1,
                            'maxParticipants': 1,
                            'maleOnly': True
                        }
                    ]
                    
                    # Insertar canción intermedia después de la sección "Tesoros de la Biblia"
                    idx_tesoros_fin = None
                    for i, parte in enumerate(partes_completas):
                        if parte.get('typeCode') in ['LECTURA']:
                            idx_tesoros_fin = i + 1
                            break
                    
                    if idx_tesoros_fin and canciones['intermedia']:
                        partes_completas.insert(idx_tesoros_fin, {
                            'typeCode': 'CANCION_INTERMEDIA',
                            'name': 'Canción intermedia',
                            'minParticipants': 0,
                            'maxParticipants': 0,
                            'metadata': {
                                'numero': canciones['intermedia']
                            }
                        })
                    
                    return {
                        'weekDate': weekDate,
                        'titulo': semana['titulo'],
                        'url': semana['url'],
                        'partes': partes_completas,
                        'tema': tema,
                        'canciones': canciones,
                        'lectura': lectura
                    }
                    
                except Exception as e:
                    if intento < max_reintentos - 1:
                        print(f"Error en semana {semana.get('titulo', '?')}, reintentando: {e}", file=sys.stderr)
                        import time
                        time.sleep(1)
                        continue
                    else:
                        print(f"Error procesando semana {semana.get('titulo', '?')} después de {max_reintentos} intentos: {e}", file=sys.stderr)
                        return None
            
            return None
        
        # Recopilar todas las tareas
        tareas_semanas = []
        
        for año in range(año_actual, año_fin + 1):
            print(f"Obteniendo meses del año {año}...", file=sys.stderr)
            lista_meses = get_lista_meses(año)
            print(f"Encontrados {len(lista_meses)} meses", file=sys.stderr)
            
            for mes_index, url_mes in enumerate(lista_meses):
                semanas_mes = get_semanas_mes(url_mes)
                for semana in semanas_mes:
                    tareas_semanas.append((año, mes_index, semana))
        
        print(f"Procesando {len(tareas_semanas)} semanas...", file=sys.stderr)
        
        # Procesar en paralelo (máximo 3 threads para evitar rate limiting)
        with ThreadPoolExecutor(max_workers=3) as executor:
            futures = {executor.submit(procesar_semana, tarea): tarea for tarea in tareas_semanas}
            
            for future in as_completed(futures):
                resultado = future.result()
                if resultado:
                    todas_semanas.append(resultado)
        
        # Ordenar por fecha
        todas_semanas.sort(key=lambda s: s['weekDate'])
        
        print(f"Total: {len(todas_semanas)} semanas encontradas", file=sys.stderr)
        print(json.dumps(todas_semanas, ensure_ascii=False))
        
    except ValueError as e:
        print(json.dumps({'error': f'Formato de fecha inválido. Use YYYY-MM-DD: {str(e)}'}, ensure_ascii=False))
        sys.exit(1)
    except Exception as e:
        print(json.dumps({'error': f'Error procesando: {str(e)}'}, ensure_ascii=False))
        sys.exit(1)
