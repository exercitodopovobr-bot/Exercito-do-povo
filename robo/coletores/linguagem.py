"""Explicação de pauta em linguagem simples, sem opinião e sem invenção.

Pedido da Sabrina em 29/12/2026, depois de ver uma pauta federal
"PRL 1 — Parecer exarado no RIC 3344/2026": a pessoa comum precisa
saber o que é, como impacta a população, quem apresentou, em que pé
está e qual é o próximo passo ANTES de tocar em A FAVOR/CONTRA.

Este módulo é determinístico (regra sobre a ementa oficial, nenhum
modelo e nenhuma opinião): traduz sigla/jargão, monta um título comum
a partir da própria ementa e só afirma impacto quando a ementa diz
quem é afetado, o que muda, valor ou prazo. Ementa vaga vira a frase
honesta "a ementa oficial não detalha o impacto". O app rotula o
resultado como "resumo em linguagem simples a partir da ementa
oficial" e linka a fonte.
"""

from __future__ import annotations

import re
import unicodedata

ROTULO_RESUMO = "Resumo em linguagem simples a partir da ementa oficial"
IMPACTO_NAO_DETALHADO = "A ementa oficial não detalha o impacto."

# Sigla/tipo oficial -> nome comum. A sigla continua no código oficial
# da pauta (metadado), nunca como título sozinha.
TIPOS_COMUNS = {
    "PL": "Projeto de lei",
    "PLO": "Projeto de lei",
    "PLC": "Projeto de lei complementar",
    "PLP": "Projeto de lei complementar",
    "PEC": "Proposta de emenda à Constituição",
    "PELOM": "Proposta de emenda à Lei Orgânica do município",
    "PDL": "Projeto de decreto legislativo",
    "PRC": "Projeto de resolução",
    "PRE": "Projeto de resolução",
    "PRL": "Parecer do relator",
    "RIC": "Requerimento de informações",
    "REQ": "Requerimento",
    "RCP": "Requerimento",
    "MPV": "Medida provisória",
    "IND": "Indicação",
    "MOC": "Moção",
    "MSG": "Mensagem do Executivo",
    "VETO": "Veto do prefeito",
    "INAD": "Parecer de inadmissibilidade",
    "PORT": "Portaria",
    "PROJETO DE LEI": "Projeto de lei",
    "PROJETO DE LEI COMPLEMENTAR": "Projeto de lei complementar",
    "PROPOSTA DE EMENDA À CONSTITUIÇÃO":
        "Proposta de emenda à Constituição",
    "PROJETO DECRETO LEGISLATIVO": "Projeto de decreto legislativo",
    "PROJETO DE RESOLUÇÃO": "Projeto de resolução",
    "REQUERIMENTO": "Requerimento",
    "EMENDA DE PLENÁRIO": "Emenda de plenário",
    "SUBEMENDA DE PLENÁRIO": "Subemenda de plenário",
}

# O que cada tipo é, em uma frase comum. É definição do instrumento,
# não opinião sobre o conteúdo da proposta.
O_QUE_E_TIPO = {
    "Projeto de lei":
        "É um projeto de lei: uma proposta de regra nova ou de mudança "
        "de regra que ainda precisa ser votada.",
    "Projeto de lei complementar":
        "É um projeto de lei complementar: uma proposta de regra que "
        "detalha um assunto previsto na Constituição ou na Lei "
        "Orgânica e ainda precisa ser votada.",
    "Proposta de emenda à Constituição":
        "É uma proposta para mudar a Constituição. Não é uma lei "
        "comum e ainda precisa ser votada.",
    "Proposta de emenda à Lei Orgânica do município":
        "É uma proposta para mudar a Lei Orgânica, que é a regra "
        "principal do município. Ainda precisa ser votada.",
    "Projeto de decreto legislativo":
        "É um projeto de decreto legislativo: uma decisão da Casa "
        "sobre um assunto da competência dela, ainda em votação.",
    "Projeto de resolução":
        "É um projeto de resolução: uma regra ou decisão interna da "
        "Casa, ainda em votação.",
    "Parecer do relator":
        "É a análise escrita do relator, o parlamentar encarregado de "
        "estudar a proposta e dizer à Casa o que concluiu. O parecer "
        "não é a lei em si.",
    "Requerimento de informações":
        "É um pedido formal de informações a um órgão público. Não "
        "muda lei: serve para cobrar uma resposta oficial.",
    "Requerimento":
        "É um pedido formal feito dentro da Casa. Não é uma lei nova.",
    "Medida provisória":
        "É uma medida provisória do governo, que o Congresso ainda "
        "precisa analisar e votar.",
    "Indicação":
        "É um pedido formal à prefeitura. Indicação não cria lei nem "
        "obriga a prefeitura a fazer: ela pede que o Executivo avalie "
        "e, se decidir, execute.",
    "Moção":
        "É uma manifestação formal da Casa, como apoio, repúdio ou "
        "pesar. Não cria lei nem serviço.",
    "Mensagem do Executivo":
        "É uma proposta enviada pelo governo (prefeito, governador ou "
        "presidente) para a Casa analisar e votar.",
    "Veto do prefeito":
        "É o veto do prefeito a um texto aprovado pelos vereadores. "
        "A Câmara ainda decide se mantém ou derruba o veto.",
    "Parecer de inadmissibilidade":
        "É a análise que conclui se a proposta pode ou não seguir "
        "tramitando na Casa.",
    "Emenda de plenário":
        "É uma mudança proposta ao texto de outra proposição durante "
        "a votação em plenário.",
    "Subemenda de plenário":
        "É uma mudança proposta a uma emenda de outra proposição "
        "durante a votação em plenário.",
}


def _sem_acento(texto):
    normalizado = unicodedata.normalize("NFKD", str(texto or ""))
    return "".join(c for c in normalizado
                   if not unicodedata.combining(c)).lower()


def limpar_texto(texto):
    """Espaço/caixa da ementa sem mudar o sentido nem o número."""
    limpo = re.sub(r"\s+", " ", str(texto or "")).strip(" \t\r\n;")
    return limpo


def _primeira_frase(texto, limite=320):
    limpo = limpar_texto(texto)
    if not limpo:
        return ""
    # Não corta em "nº 6, de 19..." nem em decimal: só em ponto final
    # seguido de espaço + maiúscula, ou no limite de tamanho.
    corte = re.search(r"\.\s+(?=[A-ZÁÉÍÓÚÂÊÔÃÕÇ])", limpo)
    frase = limpo[:corte.start() + 1] if corte else limpo
    if len(frase) > limite:
        frase = frase[:limite].rsplit(" ", 1)[0].rstrip(",;:") + "…"
    return frase


def _minuscula_inicial(texto):
    texto = limpar_texto(texto)
    if texto and texto[0].isupper() and not texto[1:2].isupper():
        return texto[0].lower() + texto[1:]
    return texto


def _maiuscula_inicial(texto):
    texto = limpar_texto(texto)
    return texto[0].upper() + texto[1:] if texto else texto


def _caixa_legivel(texto):
    """Ementa em caixa alta (ALEP) vira frase legível sem trocar
    palavra: só a caixa muda quando quase tudo está maiúsculo."""
    texto = limpar_texto(texto)
    letras = [c for c in texto if c.isalpha()]
    if letras and sum(c.isupper() for c in letras) / len(letras) > 0.75:
        texto = texto.lower()
        texto = re.sub(r"\bn[ºo](?=\s*\d)", "nº", texto, flags=re.IGNORECASE)
    return texto


def _cortar_titulo(texto, limite=118):
    texto = limpar_texto(texto).rstrip(".")
    if len(texto) <= limite:
        return texto
    return texto[:limite].rsplit(" ", 1)[0].rstrip(",;:") + "…"


def nome_comum_tipo(tipo):
    bruto = limpar_texto(tipo)
    if not bruto:
        return "Proposta"
    return (TIPOS_COMUNS.get(bruto.upper())
            or TIPOS_COMUNS.get(bruto)
            or _maiuscula_inicial(_minuscula_inicial(bruto)))


def codigo_oficial(tipo, numero, ano, titulo_oficial=None):
    """Código como a Casa chama (metadado, fora do título comum)."""
    tipo_limpo = limpar_texto(tipo)
    if numero not in (None, "") and ano not in (None, ""):
        rotulo = tipo_limpo or "Proposição"
        # Tipo longo da ALEP/SAPL vira nome comum + número; sigla fica.
        if len(rotulo) > 6:
            rotulo = nome_comum_tipo(rotulo)
        return f"{rotulo} nº {numero}/{ano}"
    return limpar_texto(titulo_oficial)


def _referencia_jargao(texto):
    """'Parecer exarado no RIC 3344/2026' -> (RIC, 3344, 2026)."""
    achado = re.search(
        r"\b(RIC|REQ|PLP|PLC|PEC|PDL|PRC|PL)\s*(?:n[ºo.]?\s*)?"
        r"(\d{1,6})\s*/\s*(\d{4})\b",
        str(texto or ""), flags=re.IGNORECASE)
    if not achado:
        return None
    return achado.group(1).upper(), achado.group(2), achado.group(3)


def _assunto_da_ementa(ementa):
    """Cláusula principal da ementa, sem o verbo burocrático inicial."""
    frase = _primeira_frase(ementa, limite=420).rstrip(".")
    if not frase:
        return ""
    padroes = [
        (r"^disp[õo]e\s+sobre\s+", ""),
        (r"^trata\s+d[aeo]s?\s+", ""),
        (r"^estabelece\s+(?:normas|regras|diretrizes)\s+"
         r"(?:para|sobre)\s+", ""),
        (r"^regulamenta\s+", ""),
        (r"^altera\s+(?:a|o|as|os)\s+", "mudar "),
        (r"^modifica\s+(?:a|o|as|os)\s+", "mudar "),
        (r"^institui\s+", "criar "),
        (r"^cria\s+", "criar "),
        (r"^autoriza\s+", "autorizar "),
        (r"^pro[íi]be\s+", "proibir "),
        (r"^obriga\s+", "obrigar "),
        (r"^determina\s+", "determinar "),
        (r"^veda\s+", "proibir "),
        (r"^concede\s+", "conceder "),
        (r"^requer\s+informa[çc][õo]es\s+", "informações "),
        (r"^solicita\s+informa[çc][õo]es\s+", "informações "),
        (r"^indica\s+ao\s+(?:prefeito|executivo)[^,.;]*?"
         r"(?:que\s+determine|que\s+promova|que\s+realize|que\s+fa[çc]a|"
         r"a\s+necessidade\s+de|a\s+possibilidade\s+de)\s+", ""),
        (r"^indica\s+ao\s+(?:prefeito|executivo)\s+", ""),
        (r"^solicita\s+", ""),
        (r"^estima\s+a\s+receita\s+e\s+fixa\s+a\s+despesa\s+",
         "orçamento: receita e despesa "),
    ]
    for padrao, troca in padroes:
        novo = re.sub(padrao, troca, frase, count=1, flags=re.IGNORECASE)
        if novo != frase:
            frase = novo
            break
    frase = re.sub(r"\s+e\s+d[áa]\s+outras\s+provid[êe]ncias$",
                   "", frase, flags=re.IGNORECASE)
    frase = re.sub(r",?\s*e\s+d[áa]\s+outras\s+provid[êe]ncias\b.*$",
                   "", frase, flags=re.IGNORECASE)
    return limpar_texto(frase)


def titulo_comum(tipo, numero, ano, ementa, titulo_oficial=None,
                 relacionada=None):
    """Título que diz o que a proposta faz, sem sigla sozinha."""
    nome_tipo = nome_comum_tipo(tipo)
    texto_base = " ".join(
        x for x in (limpar_texto(titulo_oficial), limpar_texto(ementa)) if x)
    referencia = _referencia_jargao(texto_base)
    if nome_tipo == "Parecer do relator" and referencia:
        sigla, ref_numero, ref_ano = referencia
        alvo = nome_comum_tipo(sigla).lower()
        assunto = ""
        if relacionada:
            assunto = _assunto_da_ementa(relacionada.get("ementa"))
        if assunto:
            return _cortar_titulo(
                f"Parecer sobre {alvo}: {_minuscula_inicial(assunto)}")
        return (f"Parecer do relator sobre {alvo} "
                f"nº {ref_numero}/{ref_ano}")
    if nome_tipo == "Requerimento de informações":
        assunto = _assunto_da_ementa(ementa)
        if assunto and len(assunto) > 12:
            return _cortar_titulo(
                f"Pedido de informações: {_minuscula_inicial(assunto)}")
        return "Pedido formal de informações a órgão público"
    assunto = _caixa_legivel(_assunto_da_ementa(ementa))
    if assunto and len(assunto) >= 12:
        if nome_tipo == "Indicação":
            return _cortar_titulo(
                f"Pedir à prefeitura: {_minuscula_inicial(assunto)}")
        if nome_tipo in ("Requerimento", "Moção"):
            return _cortar_titulo(
                f"{nome_tipo}: {_minuscula_inicial(assunto)}")
        return _cortar_titulo(_maiuscula_inicial(assunto))
    if numero not in (None, "") and ano not in (None, ""):
        return (f"{nome_tipo} nº {numero}/{ano} — assunto não "
                "detalhado na ementa coletada")
    return f"{nome_tipo} — assunto não detalhado na ementa coletada"


_GRUPOS_AFETADOS = [
    (r"\bidos[oa]s?\b|terceira idade|pessoa idosa", "pessoas idosas"),
    (r"\bcrian[çc]as?\b|infantil|adolescentes?\b",
     "crianças e adolescentes"),
    (r"\bestudantes?\b|\balunos?\b", "estudantes"),
    (r"\bprofessores?\b|magist[ée]rio", "professores"),
    (r"\bpacientes?\b|usu[áa]rios do sus|sa[úu]de p[úu]blica",
     "quem usa o serviço público de saúde"),
    (r"\bmoradores?\b|bairro|comunidade", "moradores da área citada"),
    (r"\bempresas?\b|com[ée]rcio|ind[úu]stria|empreendedores?",
     "empresas e comércio citados"),
    (r"\bservidores?\b|funcion[áa]rios p[úu]blicos",
     "servidores públicos"),
    (r"\bmotoristas?\b|transporte p[úu]blico|passageiros?",
     "quem usa transporte e trânsito"),
    (r"\bconsumidores?\b", "consumidores"),
    (r"\bagricultores?\b|produtores rurais|agropecu[áa]ri",
     "produtores rurais"),
    (r"\bmulheres\b", "mulheres"),
    (r"\bpessoas com defici[êe]ncia\b|pcd\b",
     "pessoas com deficiência"),
    (r"\bcontribuintes?\b|imposto|tributo|taxa\b", "contribuintes"),
    (r"\bpropriet[áa]rios?\b|im[óo]veis?\b", "proprietários de imóveis"),
    (r"\bprefeitura\b|munic[íi]pio\b|poder executivo municipal",
     "a prefeitura e os serviços do município"),
]

_ACOES_PRATICAS = [
    (r"\bpro[íi]be\b|\bveda\b", "passaria a proibir o que a ementa descreve"),
    (r"\bobrigat[óo]ri[ao]\b|\bobrig[ao]\b",
     "criaria uma obrigação para quem a ementa cita"),
    (r"\bautoriza\b", "autorizaria o poder público a fazer o que a ementa descreve"),
    (r"\binstitui\b|\bcria\b", "criaria o que a ementa descreve"),
    (r"\baltera\b|\bmodifica\b", "mudaria a regra atual citada na ementa"),
    (r"\bmulta\b|san[çc][õo]es|penalidade",
     "prevê multa ou sanção para quem descumprir"),
    (r"\bbenef[íi]cio\b|aux[íi]lio\b|isen[çc][ãa]o|desconto",
     "trata de benefício, auxílio, isenção ou desconto citado na ementa"),
    (r"\baumenta\b|\breduz\b|\bprorroga\b",
     "muda valor, prazo ou alcance do que a ementa cita"),
]


def _valores_e_prazos(ementa):
    achados = []
    for valor in re.findall(
            r"R\$\s*[\d.]+(?:,\d{2})?(?:\s*(?:mil|milh[õo]es|bilh[õo]es))?",
            ementa or "", flags=re.IGNORECASE)[:2]:
        achados.append("a ementa cita " + limpar_texto(valor))
    for prazo in re.findall(
            r"\b\d+\s*(?:dias|meses|anos)\b", ementa or "",
            flags=re.IGNORECASE)[:1]:
        achados.append("a ementa cita prazo de " + limpar_texto(prazo))
    return achados


def como_impacta(tipo, ementa, relacionada=None):
    """Impacto só do que a ementa sustenta; senão, frase honesta."""
    nome_tipo = nome_comum_tipo(tipo)
    texto = limpar_texto(ementa)
    texto_relacionada = limpar_texto((relacionada or {}).get("ementa"))
    base = texto_relacionada or texto
    if nome_tipo in ("Requerimento de informações", "Parecer do relator",
                     "Moção", "Parecer de inadmissibilidade"):
        if nome_tipo == "Parecer do relator" and texto_relacionada:
            return ("O parecer, sozinho, não muda a vida da população: "
                    "ele analisa o pedido citado. " +
                    IMPACTO_NAO_DETALHADO)
        return ("Não cria obrigação direta para a população. " +
                IMPACTO_NAO_DETALHADO)
    if not base or len(base) < 25:
        return IMPACTO_NAO_DETALHADO
    if nome_tipo == "Indicação":
        assunto = _assunto_da_ementa(base)
        if assunto:
            return ("Se a prefeitura atender, o pedido é: " +
                    _minuscula_inicial(_primeira_frase(assunto, 220)) +
                    ". A indicação, sozinha, não garante a obra ou o "
                    "serviço.")
        return IMPACTO_NAO_DETALHADO

    sem_acento = _sem_acento(base)
    grupos = []
    for padrao, rotulo in _GRUPOS_AFETADOS:
        if re.search(padrao, base, flags=re.IGNORECASE) \
                and rotulo not in grupos:
            grupos.append(rotulo)
    acoes = []
    for padrao, rotulo in _ACOES_PRATICAS:
        if re.search(padrao, base, flags=re.IGNORECASE) \
                and rotulo not in acoes:
            acoes.append(rotulo)
    valores = _valores_e_prazos(base)
    # "Dispõe sobre X" sem ação/grupo/valor não sustenta impacto.
    if not grupos and not acoes and not valores:
        return IMPACTO_NAO_DETALHADO
    partes = []
    if grupos:
        partes.append("Pela ementa, afeta principalmente " +
                      ", ".join(grupos[:3]) + ".")
    if acoes:
        partes.append("Na prática, " + "; ".join(acoes[:2]) + ".")
    if valores:
        partes.append("Custo/prazo citado: " + "; ".join(valores) +
                      " — a ementa não diz aqui quem paga ou recebe, "
                      "salvo se o texto oficial completo detalhar.")
    if not partes:
        return IMPACTO_NAO_DETALHADO
    # Evita transformar palavra solta em promessa: sempre amarra na
    # ementa e não diz que o efeito já vale.
    if nome_tipo.startswith("Projeto") or nome_tipo.startswith("Proposta"):
        partes.append("Isso só vale se for aprovado e virar regra.")
    return " ".join(partes)


def _situacao_e_proximo(situacao_oficial, local_atual, data_prevista,
                        em_tramitacao, resultado):
    situacao = limpar_texto(situacao_oficial)
    local = limpar_texto(local_atual)
    resultado = limpar_texto(resultado)
    if data_prevista:
        data = str(data_prevista)[:10]
        m = re.match(r"(\d{4})-(\d{2})-(\d{2})", data)
        data_br = f"{m.group(3)}/{m.group(2)}/{m.group(1)}" if m else data
        return (situacao or "Está na agenda oficial da Casa.",
                f"Está prevista na agenda oficial para {data_br}. "
                "A Casa pode manter, adiar ou mudar a pauta.")
    texto_situacao = _sem_acento(" ".join(
        x for x in (situacao, local, resultado) if x))
    if resultado:
        return resultado, "Não há próximo passo de votação informado na fonte coletada."
    if any(p in texto_situacao for p in
           ("arquivad", "aprovad", "rejeitad", "sancionad", "promulgad",
            "encerrad", "concluid")):
        comum = {"ARQUIVADA": "Arquivada.", "APROVADA": "Aprovada.",
                 "REJEITADA": "Rejeitada."}.get(situacao.upper(), situacao)
        return (comum or local or "Encerrada na fonte oficial.",
                "Não há próximo passo de votação informado na fonte coletada.")
    if em_tramitacao is False:
        return (situacao or "Não está em tramitação na fonte oficial.",
                "O resultado e o próximo passo não foram detalhados "
                "na fonte coletada.")
    if local:
        return (situacao or f"Está em {local}.",
                f"A fonte indica que está em {local}. A data da "
                "próxima votação não foi informada na fonte coletada.")
    if situacao:
        return (situacao,
                "Próximo passo: análise e votação na Casa. A data não "
                "foi informada na fonte coletada.")
    if em_tramitacao is True:
        return ("Está em tramitação.",
                "Próximo passo: análise e votação na Casa. A data não "
                "foi informada na fonte coletada.")
    return ("Situação não informada na fonte coletada.",
            "Próximo passo não informado na fonte coletada.")


def explicar_pauta(*, tipo=None, numero=None, ano=None, ementa=None,
                   ementa_detalhada=None, titulo_oficial=None,
                   autor=None, situacao_oficial=None, local_atual=None,
                   data_prevista=None, em_tramitacao=None,
                   resultado=None, relacionada=None):
    """Bloco completo que o app mostra antes de A FAVOR/CONTRA."""
    nome_tipo = nome_comum_tipo(tipo)
    ementa_limpa = limpar_texto(ementa)
    detalhada = limpar_texto(ementa_detalhada)
    # Ementa completa: a detalhada só entra se for mais completa que a
    # curta; nenhuma das duas é reescrita aqui.
    ementa_oficial = detalhada if len(detalhada) > len(ementa_limpa) \
        else ementa_limpa
    titulo = titulo_comum(tipo, numero, ano, ementa_oficial,
                          titulo_oficial, relacionada)
    frase_ementa = _primeira_frase(ementa_oficial, limite=360)
    definicao = O_QUE_E_TIPO.get(
        nome_tipo,
        f"É uma proposição do tipo {nome_tipo.lower()}, ainda em "
        "análise na Casa.")
    if nome_tipo == "Parecer do relator" and _referencia_jargao(frase_ementa) \
            and len(frase_ementa) < 80 and not relacionada:
        o_que_e = definicao + (" A ementa coletada só diz que o parecer é " \
            "sobre um pedido de informações; ela não detalha o assunto " \
            "nem qual órgão deve responder.")
    elif frase_ementa:
        frase_ementa = _maiuscula_inicial(_caixa_legivel(frase_ementa))
        o_que_e = definicao + " Pela ementa oficial: " + \
            _minuscula_inicial(frase_ementa.rstrip(".")) + "."
    elif relacionada and relacionada.get("ementa"):
        o_que_e = definicao + " A proposição ligada a ela diz: " + \
            _minuscula_inicial(
                _primeira_frase(relacionada["ementa"], 320).rstrip(".")) + "."
    else:
        o_que_e = definicao + " A ementa coletada não detalha o assunto."
    situacao, proximo = _situacao_e_proximo(
        situacao_oficial, local_atual, data_prevista, em_tramitacao,
        resultado)
    return {
        "tituloComum": titulo,
        "codigoOficial": codigo_oficial(
            tipo, numero, ano, titulo_oficial),
        "tipoComum": nome_tipo,
        "oQueE": o_que_e,
        "comoImpacta": como_impacta(tipo, ementa_oficial, relacionada),
        "autor": limpar_texto(autor) or
                 "Autor não informado na fonte coletada.",
        "situacao": situacao,
        "proximoPasso": proximo,
        "ementaOficial": ementa_oficial,
        "rotulo": ROTULO_RESUMO,
    }
