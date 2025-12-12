"""
Mapea los títulos obtenidos de JW.org a códigos de tipos de asignación del sistema
"""
import re

def normalizar_titulo(titulo: str) -> str:
    """Normaliza un título eliminando caracteres especiales y convirtiendo a minúsculas"""
    return re.sub(r'[^a-z0-9\s]', '', titulo.lower().strip())

def mapear_tipo_asignacion(titulo: str, seccion: str) -> dict:
    """
    Mapea un título de JW.org a un tipo de asignación del sistema
    
    Args:
        titulo: Título de la parte del programa
        seccion: 'tesoros', 'ministerio' o 'vida_cristiana'
    
    Returns:
        Dict con 'typeCode', 'name', 'minParticipants', 'maxParticipants', 'maleOnly'
    """
    titulo_norm = normalizar_titulo(titulo)
    
    # Tesoros de la Biblia
    if seccion == 'tesoros':
        if 'lectura de la biblia' in titulo_norm or 'lectura bíblica' in titulo_norm:
            return {
                'typeCode': 'LECTURA',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
        elif 'busquemos perlas' in titulo_norm or 'perlas escondidas' in titulo_norm:
            return {
                'typeCode': 'PERLAS',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
        else:
            # Discurso de tesoros (por defecto)
            return {
                'typeCode': 'DISCURSO_TESOROS_1',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
    
    # Seamos Mejores Maestros
    elif seccion == 'ministerio':
        if 'empecemos conversaciones' in titulo_norm or 'empecemos una conversación' in titulo_norm:
            return {
                'typeCode': 'EMP_CONV',
                'name': titulo,
                'minParticipants': 2,
                'maxParticipants': 2,
                'maleOnly': False
            }
        elif 'revisita' in titulo_norm or 'haga revisitas' in titulo_norm:
            return {
                'typeCode': 'REV',
                'name': titulo,
                'minParticipants': 2,
                'maxParticipants': 2,
                'maleOnly': False
            }
        elif 'curso biblico' in titulo_norm or 'haga discípulos' in titulo_norm or 'discipulos' in titulo_norm:
            return {
                'typeCode': 'DISC',
                'name': titulo,
                'minParticipants': 2,
                'maxParticipants': 2,
                'maleOnly': False
            }
        elif 'explique sus creencias' in titulo_norm or 'explique' in titulo_norm:
            return {
                'typeCode': 'EXPLIQUE',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 2,
                'maleOnly': False
            }
        elif 'discurso' in titulo_norm or 'sea claro' in titulo_norm:
            return {
                'typeCode': 'DISCURSO_MM',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
        else:
            # Por defecto, empecemos conversaciones
            return {
                'typeCode': 'EMP_CONV',
                'name': titulo,
                'minParticipants': 2,
                'maxParticipants': 2,
                'maleOnly': False
            }
    
    # Nuestra Vida Cristiana
    elif seccion == 'vida_cristiana':
        if 'necesidades' in titulo_norm or 'necesidad de' in titulo_norm:
            return {
                'typeCode': 'NECESIDADES',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True,
                'requiresPrivilege': True
            }
        elif 'análisis' in titulo_norm or 'analisis' in titulo_norm:
            return {
                'typeCode': 'ANALISIS',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
        elif 'estudio b' in titulo_norm and 'blico' in titulo_norm:
            # Detecta "estudio bíblico" o "estudio biblico" (con o sin acento)
            # Como normalizar_titulo elimina acentos, "bíblico" se vuelve "bblico"
            return {
                'typeCode': 'ESTUDIO',
                'name': titulo,
                'minParticipants': 2,
                'maxParticipants': 2,
                'maleOnly': True,
                'requiresPrivilege': True
            }
        else:
            # Cualquier otra parte de Vida Cristiana tiene 1 participante
            # (No es ESPECIAL con 2, ya que solo ESTUDIO tiene conductor y lector)
            return {
                'typeCode': 'ESPECIAL',
                'name': titulo,
                'minParticipants': 1,
                'maxParticipants': 1,
                'maleOnly': True
            }
    
    # Fallback - por defecto 1 participante
    return {
        'typeCode': 'ESPECIAL',
        'name': titulo,
        'minParticipants': 1,
        'maxParticipants': 1,
        'maleOnly': True
    }
