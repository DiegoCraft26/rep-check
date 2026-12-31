#!/usr/bin/env python3
"""Generador determinista de 30 casos sintéticos (CFDI 4.0 PPD + REP Pagos 2.0).

NO usa datos reales: RFC, nombres, UUID, certificados y montos son ficticios.
Uso:
    python3 fixtures/generate.py            # regenera fixtures/xml y manifest.json
    python3 fixtures/generate.py --check    # verifica que los archivos coinciden

Salida:
    fixtures/xml/<caso>/*.xml
    fixtures/manifest.json  (resultado esperado por caso)
"""
from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
XML_DIR = ROOT / "xml"
MANIFEST = ROOT / "manifest.json"

EMISOR_RFC = "AAA010101AAA"
EMISOR_NOMBRE = "EMPRESA EMISORA SIN DATOS REALES SA DE CV"
RECEPTOR_RFC = "BBB010101BBB"
RECEPTOR_NOMBRE = "CLIENTE RECEPTOR SIN DATOS REALES SA DE CV"

TOL = 0.01


def money(x) -> str:
    return f"{float(x):.2f}"


def uuid(kind: int, n: int) -> str:
    """UUID sintético válido en formato (versión 4, variante 8)."""
    prefix = {1: "10000000", 2: "20000000", 3: "30000000"}[kind]
    return f"{prefix}-0000-4000-8000-{n:012d}"


def invoice_xml(
    *,
    uuid_value: str,
    fecha: str = "2026-01-10T10:00:00",
    subtotal: str = "10000.00",
    total: str = "11600.00",
    moneda: str = "MXN",
    tipo_cambio: str | None = None,
    metodo_pago: str | None = "PPD",
    forma_pago: str = "99",
    tipo: str = "I",
    version: str = "4.0",
    emisor_rfc: str = EMISOR_RFC,
    receptor_rfc: str = RECEPTOR_RFC,
    serie: str = "A",
    folio: str = "1001",
    timbre: bool = True,
    relacionado: str | None = None,
    iva: bool = True,
    conceptos: list[dict] | None = None,
    include_receptor: bool = True,
    include_total: bool = True,
    exportacion: str = "01",
    lugar: str = "64000",
) -> str:
    ns = "http://www.sat.gob.mx/cfd/4" if version == "4.0" else "http://www.sat.gob.mx/cfd/3"
    if conceptos is None:
        conceptos = [
            {
                "descripcion": "Servicio de prueba sintética",
                "cantidad": "1",
                "valor": subtotal,
                "importe": subtotal,
                "base": subtotal,
                "iva_importe": "1600.00" if iva else "0.00",
                "tasa": "0.160000" if iva else "0.000000",
            }
        ]
    conceptos_xml = []
    for c in conceptos:
        impuestos = ""
        if iva:
            impuestos = (
                "<cfdi:Impuestos><cfdi:Traslados>"
                f'<cfdi:Traslado Base="{c["base"]}" Impuesto="002" TipoFactor="Tasa" '
                f'TasaOCuota="0.160000" Importe="{c["iva_importe"]}"/>'
                "</cfdi:Traslados></cfdi:Impuestos>"
            )
            objeto = "02"
        else:
            objeto = "01"
        conceptos_xml.append(
            f'<cfdi:Concepto ClaveProdServ="01010101" Cantidad="{c["cantidad"]}" ClaveUnidad="E48" '
            f'Unidad="Servicio" Descripcion="{c["descripcion"]}" ValorUnitario="{c["valor"]}" '
            f'Importe="{c["importe"]}" ObjetoImp="{objeto}">{impuestos}</cfdi:Concepto>'
        )
    conceptos_block = "<cfdi:Conceptos>" + "".join(conceptos_xml) + "</cfdi:Conceptos>"

    impuestos_block = ""
    if iva:
        impuestos_block = (
            f'<cfdi:Impuestos TotalImpuestosTrasladados="{money(float(total) - float(subtotal))}">'
            "<cfdi:Traslados>"
            f'<cfdi:Traslado Base="{subtotal}" Impuesto="002" TipoFactor="Tasa" '
            f'TasaOCuota="0.160000" Importe="{money(float(total) - float(subtotal))}"/>'
            "</cfdi:Traslados></cfdi:Impuestos>"
        )

    relacionado_block = ""
    if relacionado:
        relacionado_block = (
            '<cfdi:CfdiRelacionados TipoRelacion="01">'
            f'<cfdi:CfdiRelacionado UUID="{relacionado}"/>'
            "</cfdi:CfdiRelacionados>"
        )

    receptor_block = ""
    if include_receptor:
        receptor_block = (
            f'<cfdi:Receptor Rfc="{receptor_rfc}" Nombre="{RECEPTOR_NOMBRE}" '
            f'DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="G03"/>'
        )

    total_attr = f' Total="{total}"' if include_total else ""
    subclass = ""
    if tipo in ("I", "E") and metodo_pago:
        subclass += f' MetodoPago="{metodo_pago}"'
    if tipo in ("I", "E"):
        subclass += f' FormaPago="{forma_pago}"'
    tipo_cambio_attr = f' TipoCambio="{tipo_cambio}"' if tipo_cambio else ""

    timbre_block = ""
    if timbre:
        timbre_block = (
            "<cfdi:Complemento>"
            '<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" '
            'xsi:schemaLocation="http://www.sat.gob.mx/TimbreFiscalDigital '
            'http://www.sat.gob.mx/sitio_internet/cfd/TimbreFiscalDigital/TimbreFiscalDigitalv11.xsd" '
            'Version="1.1" '
            f'UUID="{uuid_value}" FechaTimbrado="{fecha[:10]}T10:01:00" '
            'RfcProvCertif="SAT970701NN3" SelloCFD="c2VsbG8tc2ludGV0aWNv" '
            'NoCertificadoSAT="00001000000500000000" SelloSAT="c2VsbG8tc2ludGV0aWNv"/>'
            "</cfdi:Complemento>"
        )

    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        f'<cfdi:Comprobante xmlns:cfdi="{ns}" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
        f'xsi:schemaLocation="{ns} http://www.sat.gob.mx/sitio_internet/cfd/4/cfdv40.xsd" '
        f'Version="{version}" Serie="{serie}" Folio="{folio}" Fecha="{fecha}" '
        'NoCertificado="00001000000700000000" Certificado="c2VsbG8tc2ludGV0aWNv" '
        f'SubTotal="{subtotal}" Moneda="{moneda}"{tipo_cambio_attr}{total_attr} '
        f'TipoDeComprobante="{tipo}" Exportacion="{exportacion}"{subclass} LugarExpedicion="{lugar}">'
        f'<cfdi:Emisor Rfc="{emisor_rfc}" Nombre="{EMISOR_NOMBRE}" RegimenFiscal="601"/>'
        f"{receptor_block}{relacionado_block}{conceptos_block}{impuestos_block}{timbre_block}"
        "</cfdi:Comprobante>\n"
    )


def docto_xml(
    *,
    id_documento: str,
    folio: str = "1001",
    moneda_dr: str = "MXN",
    equivalencia: str = "1",
    num_parcialidad: int | str = 1,
    saldo_ant: str = "11600.00",
    pagado: str = "11600.00",
    insoluto: str = "0.00",
    objeto_imp: str = "02",
) -> str:
    # ObjetoImpDR 02 exige ImpuestosDR (CRP20246): IVA 16% proporcional al pago.
    impuestos = ""
    if objeto_imp == "02":
        base = float(pagado) / 1.16
        impuestos = (
            "<pago20:ImpuestosDR><pago20:TrasladosDR>"
            f'<pago20:TrasladoDR BaseDR="{base:.6f}" ImpuestoDR="002" TipoFactorDR="Tasa" '
            f'TasaOCuotaDR="0.160000" ImporteDR="{base * 0.16:.6f}"/>'
            "</pago20:TrasladosDR></pago20:ImpuestosDR>"
        )
    return (
        f'<pago20:DoctoRelacionado IdDocumento="{id_documento}" Serie="A" Folio="{folio}" '
        f'MonedaDR="{moneda_dr}" EquivalenciaDR="{equivalencia}" NumParcialidad="{num_parcialidad}" '
        f'ImpSaldoAnt="{saldo_ant}" ImpPagado="{pagado}" ImpSaldoInsoluto="{insoluto}" '
        f'ObjetoImpDR="{objeto_imp}">{impuestos}</pago20:DoctoRelacionado>'
    )


def pago_xml(
    *,
    fecha: str = "2026-01-15T12:00:00",
    forma: str = "03",
    moneda: str = "MXN",
    tipo_cambio: str = "1",
    monto: str = "11600.00",
    doctos: list[str],
) -> str:
    return (
        f'<pago20:Pago FechaPago="{fecha}" FormaDePagoP="{forma}" MonedaP="{moneda}" '
        f'TipoCambioP="{tipo_cambio}" Monto="{monto}">' + "".join(doctos) + "</pago20:Pago>"
    )


def rep_xml(
    *,
    uuid_value: str,
    fecha: str = "2026-01-15T12:05:00",
    # El REP lo emite quien recibe el pago (emisor de la factura) a nombre del cliente.
    emisor_rfc: str = EMISOR_RFC,
    receptor_rfc: str = RECEPTOR_RFC,
    pagos: list[str] | None = None,
    monto_total: str | None = None,
    version_pagos: str = "2.0",
    pago_version_value: str = "2.0",
    timbre: bool = True,
) -> str:
    if pagos is None:
        pagos = [pago_xml(doctos=[docto_xml(id_documento=uuid(1, 1))])]
    if monto_total is None:
        total = 0.0
        for p in pagos:
            import re

            # MontoTotalPagos va en MXN: suma de Monto x TipoCambioP (CRP20211).
            m = re.search(r'TipoCambioP="([0-9.]+)" Monto="([0-9.]+)"', p)
            if m:
                total += float(m.group(1)) * float(m.group(2))
        monto_total = money(total)
    pagos_block = "".join(pagos)
    ns_pagos = "http://www.sat.gob.mx/Pagos20"
    comp_inner = (
        f'<pago20:Pagos xmlns:pago20="{ns_pagos}" Version="{pago_version_value}">'
        f'<pago20:Totales MontoTotalPagos="{monto_total}"/>{pagos_block}'
        "</pago20:Pagos>"
    )
    timbre_block = ""
    if timbre:
        timbre_block = (
            '<tfd:TimbreFiscalDigital xmlns:tfd="http://www.sat.gob.mx/TimbreFiscalDigital" '
            'xsi:schemaLocation="http://www.sat.gob.mx/TimbreFiscalDigital '
            'http://www.sat.gob.mx/sitio_internet/cfd/TimbreFiscalDigital/TimbreFiscalDigitalv11.xsd" '
            'Version="1.1" '
            f'UUID="{uuid_value}" FechaTimbrado="{fecha[:10]}T12:06:00" '
            'RfcProvCertif="SAT970701NN3" SelloCFD="c2VsbG8tc2ludGV0aWNv" '
            'NoCertificadoSAT="00001000000500000000" SelloSAT="c2VsbG8tc2ludGV0aWNv"/>'
        )
    return (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" '
        'xsi:schemaLocation="http://www.sat.gob.mx/cfd/4 http://www.sat.gob.mx/sitio_internet/cfd/4/cfdv40.xsd" '
        f'Version="4.0" Serie="P" Folio="2001" Fecha="{fecha}" '
        'NoCertificado="00001000000700000000" Certificado="c2VsbG8tc2ludGV0aWNv" '
        'SubTotal="0" Moneda="XXX" Total="0" TipoDeComprobante="P" Exportacion="01" LugarExpedicion="64000">'
        f'<cfdi:Emisor Rfc="{emisor_rfc}" Nombre="{EMISOR_NOMBRE}" RegimenFiscal="601"/>'
        f'<cfdi:Receptor Rfc="{receptor_rfc}" Nombre="{RECEPTOR_NOMBRE}" '
        'DomicilioFiscalReceptor="64000" RegimenFiscalReceptor="603" UsoCFDI="CP01"/>'
        f"<cfdi:Conceptos/>"
        f"<cfdi:Complemento>{comp_inner}{timbre_block}</cfdi:Complemento>"
        "</cfdi:Comprobante>\n"
    )


def build_cases() -> list[dict]:
    cases: list[dict] = []
    inv1 = uuid(1, 1)
    inv2 = uuid(1, 2)
    inv3 = uuid(1, 3)
    rep1 = uuid(2, 1)
    rep2 = uuid(2, 2)
    rep3 = uuid(2, 3)
    nc1 = uuid(3, 1)

    def add(cid, desc, files: dict[str, str], expected: dict):
        cases.append({"id": cid, "description": desc, "files": files, "expected": expected})

    # 01 pagada total
    add(
        "01-pagada-total",
        "Factura PPD pagada en una sola exhibición mediante un REP.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 02 parcialidad 1 de 2
    add(
        "02-parcialidad-1de2",
        "Factura PPD con primera parcialidad; queda saldo insoluto de 6600.00.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="5000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=1, saldo_ant="11600.00",
                                pagado="5000.00", insoluto="6600.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PARCIAL", "pagado": "5000.00", "saldo": "6600.00", "moneda": "MXN"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 03 parcialidades completas en dos REP
    add(
        "03-parcialidades-completas",
        "Dos parcialidades en dos REP consecutivos completan la factura.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep_1.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        fecha="2026-01-15T12:00:00",
                        monto="5000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=1, saldo_ant="11600.00",
                                pagado="5000.00", insoluto="6600.00",
                            )
                        ],
                    )
                ],
            ),
            "rep_2.xml": rep_xml(
                uuid_value=rep2,
                fecha="2026-02-15T12:05:00",
                pagos=[
                    pago_xml(
                        fecha="2026-02-15T12:00:00",
                        monto="6600.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=2, saldo_ant="6600.00",
                                pagado="6600.00", insoluto="0.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 2,
        },
    )

    # 04 sobrepago
    add(
        "04-sobrepago",
        "El REP paga más que el saldo insoluto y más que el total de la factura.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="12000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=1, saldo_ant="11600.00",
                                pagado="12000.00", insoluto="-400.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "EXCEDIDA", "pagado": "12000.00", "saldo": "-400.00", "moneda": "MXN"}],
            "alertCodes": ["R08:PAGO_EXCEDE_SALDO", "R08:SOBREPAGO"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 05 sin REP
    add(
        "05-sin-rep",
        "Factura PPD sin complemento de pago en el lote: se informa sin REP.",
        {"factura.xml": invoice_xml(uuid_value=inv1)},
        {
            "invoices": [{"uuid": inv1, "status": "SIN_REP", "pagado": "0.00", "saldo": "11600.00", "moneda": "MXN"}],
            "alertCodes": ["R02:SIN_REP"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 0,
        },
    )

    # 06 PUE
    add(
        "06-pue",
        "Factura PUE (pago en una sola exhibición) no requiere REP.",
        {"factura.xml": invoice_xml(uuid_value=inv1, metodo_pago="PUE", forma_pago="03")},
        {
            "invoices": [{"uuid": inv1, "status": "NO_PPD", "pagado": "0.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 0,
        },
    )

    # 07 un REP paga varias facturas
    add(
        "07-rep-multi-factura",
        "Un solo REP con un Pago que liquida tres facturas PPD.",
        {
            "factura_1.xml": invoice_xml(uuid_value=inv1, folio="1001"),
            "factura_2.xml": invoice_xml(
                uuid_value=inv2, folio="1002", subtotal="5000.00", total="5800.00",
                conceptos=[{"descripcion": "Servicio 2", "cantidad": "1", "valor": "5000.00", "importe": "5000.00", "base": "5000.00", "iva_importe": "800.00", "tasa": "0.160000"}],
            ),
            "factura_3.xml": invoice_xml(
                uuid_value=inv3, folio="1003", subtotal="20000.00", total="23200.00",
                conceptos=[{"descripcion": "Servicio 3", "cantidad": "1", "valor": "20000.00", "importe": "20000.00", "base": "20000.00", "iva_importe": "3200.00", "tasa": "0.160000"}],
            ),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="40600.00",
                        doctos=[
                            docto_xml(id_documento=inv1, folio="1001"),
                            docto_xml(id_documento=inv2, folio="1002", saldo_ant="5800.00", pagado="5800.00"),
                            docto_xml(id_documento=inv3, folio="1003", saldo_ant="23200.00", pagado="23200.00"),
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [
                {"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"},
                {"uuid": inv2, "status": "PAGADA", "pagado": "5800.00", "saldo": "0.00", "moneda": "MXN"},
                {"uuid": inv3, "status": "PAGADA", "pagado": "23200.00", "saldo": "0.00", "moneda": "MXN"},
            ],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 08 UUID huerfano
    add(
        "08-uuid-huerfano",
        "REP que referencia una factura que no está en el lote.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="12600.00",
                        doctos=[
                            docto_xml(id_documento=inv1),
                            docto_xml(id_documento="99999999-9999-4999-8999-999999999999", folio="9999", saldo_ant="1000.00", pagado="1000.00"),
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R05:UUID_HUERFANO"],
            "fileErrors": [],
            "orphanUuids": ["99999999-9999-4999-8999-999999999999"],
            "paymentDocs": 1,
        },
    )

    # 09 RFC mismatch
    add(
        "09-rfc-mismatch",
        "REP emitido por un RFC distinto al emisor de la factura.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1, emisor_rfc="CCC010101CCC"),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R04:RFC_MISMATCH"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 10 saldo insoluto mal
    add(
        "10-saldo-insoluto-malo",
        "ImpSaldoInsoluto no es igual a ImpSaldoAnt menos ImpPagado.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        doctos=[
                            docto_xml(
                                id_documento=inv1, saldo_ant="11600.00",
                                pagado="11600.00", insoluto="100.00",
                            )
                        ]
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R06:SALDO_INSOLUTO"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 11 parcialidad desordenada
    add(
        "11-parcialidad-desordenada",
        "Primera parcialidad del lote llega con NumParcialidad=2.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="5000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=2,
                                saldo_ant="11600.00", pagado="5000.00", insoluto="6600.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "5000.00", "saldo": "6600.00", "moneda": "MXN"}],
            "alertCodes": ["R07:PARCIALIDAD_ORDEN"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 12 moneda USD consistente
    add(
        "12-moneda-usd-ok",
        "Factura en USD pagada en USD con tipo de cambio; sin alertas.",
        {
            "factura.xml": invoice_xml(
                uuid_value=inv1, subtotal="1000.00", total="1000.00", moneda="USD",
                tipo_cambio="17.5", iva=False,
                conceptos=[{"descripcion": "Servicio en dólares", "cantidad": "1", "valor": "1000.00", "importe": "1000.00", "base": "1000.00", "iva_importe": "0.00", "tasa": "0.000000"}],
            ),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        moneda="USD", tipo_cambio="17.5", monto="1000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, moneda_dr="USD", equivalencia="1",
                                saldo_ant="1000.00", pagado="1000.00", insoluto="0.00", objeto_imp="01",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "1000.00", "saldo": "0.00", "moneda": "USD"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 13 totales REP mal
    add(
        "13-rep-totales-mal",
        "MontoTotalPagos del complemento no coincide con la suma de Pago.Monto en MXN.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1, monto_total="11000.00"),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R10:TOTALES_INCONSISTENTES"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 14 fecha pago anterior
    add(
        "14-fecha-pago-anterior",
        "FechaPago anterior a la fecha de la factura relacionada.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1, fecha="2026-01-10T10:00:00"),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                fecha="2026-01-05T12:05:00",
                pagos=[
                    pago_xml(
                        fecha="2026-01-05T12:00:00",
                        doctos=[docto_xml(id_documento=inv1)],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R11:FECHA_PAGO_ANTERIOR"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 15 nota de credito relacionada
    add(
        "15-nota-credito",
        "Factura pagada con una nota de crédito (CFDI Egreso) relacionada.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1),
            "nota_credito.xml": invoice_xml(
                uuid_value=nc1, tipo="E", serie="NC", folio="501",
                subtotal="1000.00", total="1160.00", relacionado=inv1,
                metodo_pago="PUE", forma_pago="30",
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R12:NOTA_CREDITO_RELACIONADA"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 16 xml roto
    add(
        "16-xml-roto",
        "Lote con un XML truncado y un par factura/REP válidos.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1),
            "roto.xml": '<?xml version="1.0"?><cfdi:Comprobante xmlns:cfdi="http://www.sat.gob.mx/cfd/4" Version="4.0"><cfdi:Emisor',
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R01:XML_INVALIDO"],
            "fileErrors": ["roto.xml"],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 17 sin timbre
    add(
        "17-sin-timbre",
        "Factura sin TimbreFiscalDigital (no tiene UUID para cruzar).",
        {"factura.xml": invoice_xml(uuid_value=inv1, timbre=False)},
        {
            "invoices": [],
            "alertCodes": ["R01:SIN_TIMBRE"],
            "fileErrors": ["factura.xml"],
            "orphanUuids": [],
            "paymentDocs": 0,
        },
    )

    # 18 version 3.3
    add(
        "18-version-3-3",
        "CFDI 3.3 no soportado; se reporta como error de versión.",
        {"factura.xml": invoice_xml(uuid_value=inv1, version="3.3")},
        {
            "invoices": [],
            "alertCodes": ["R01:VERSION_NO_SOPORTADA"],
            "fileErrors": ["factura.xml"],
            "orphanUuids": [],
            "paymentDocs": 0,
        },
    )

    # 19 moneda DR mismatch
    add(
        "19-moneda-dr-mismatch",
        "DoctoRelacionado con MonedaDR distinta a la moneda de la factura.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        doctos=[
                            docto_xml(
                                id_documento=inv1, moneda_dr="USD", equivalencia="1",
                                saldo_ant="11600.00", pagado="11600.00", insoluto="0.00",
                            )
                        ]
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R09:MONEDA_MISMATCH"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 20 un REP con dos Pagos
    add(
        "20-rep-multi-pago",
        "Un REP con dos nodos Pago que liquidan dos facturas.",
        {
            "factura_1.xml": invoice_xml(uuid_value=inv1, folio="1001"),
            "factura_2.xml": invoice_xml(
                uuid_value=inv2, folio="1002", subtotal="5000.00", total="5800.00",
                conceptos=[{"descripcion": "Servicio 2", "cantidad": "1", "valor": "5000.00", "importe": "5000.00", "base": "5000.00", "iva_importe": "800.00", "tasa": "0.160000"}],
            ),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                fecha="2026-01-20T12:05:00",
                pagos=[
                    pago_xml(
                        fecha="2026-01-15T12:00:00", monto="11600.00",
                        doctos=[docto_xml(id_documento=inv1, folio="1001")],
                    ),
                    pago_xml(
                        fecha="2026-01-20T12:00:00", monto="5800.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv2, folio="1002", saldo_ant="5800.00",
                                pagado="5800.00", insoluto="0.00",
                            )
                        ],
                    ),
                ],
            ),
        },
        {
            "invoices": [
                {"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"},
                {"uuid": inv2, "status": "PAGADA", "pagado": "5800.00", "saldo": "0.00", "moneda": "MXN"},
            ],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 21 parcialidad con saldo anterior inconsistente
    add(
        "21-parcialidad-saldo-anterior-malo",
        "Segunda parcialidad con ImpSaldoAnt que no coincide con el insoluto previo.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep_1.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        fecha="2026-01-15T12:00:00", monto="5000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=1, saldo_ant="11600.00",
                                pagado="5000.00", insoluto="6600.00",
                            )
                        ],
                    )
                ],
            ),
            "rep_2.xml": rep_xml(
                uuid_value=rep2,
                fecha="2026-02-15T12:05:00",
                pagos=[
                    pago_xml(
                        fecha="2026-02-15T12:00:00", monto="4000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=2, saldo_ant="11600.00",
                                pagado="4000.00", insoluto="7600.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "9000.00", "saldo": "2600.00", "moneda": "MXN"}],
            "alertCodes": ["R07:PARCIALIDAD_ORDEN"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 2,
        },
    )

    # 22 UUID duplicado
    add(
        "22-uuid-duplicado",
        "La misma factura aparece en dos archivos; se conserva una y se avisa.",
        {
            "factura_a.xml": invoice_xml(uuid_value=inv1),
            "factura_b.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R01:UUID_DUPLICADO"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 23 REP version 1.0
    add(
        "23-rep-version-1",
        "Complemento de Pago versión 1.0 (no soportado; se pide Pagos 2.0).",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1, version_pagos="1.0", pago_version_value="1.0"),
        },
        {
            "invoices": [{"uuid": inv1, "status": "SIN_REP", "pagado": "0.00", "saldo": "11600.00", "moneda": "MXN"}],
            "alertCodes": ["R02:SIN_REP", "R03:VERSION_PAGOS"],
            "fileErrors": ["rep.xml"],
            "orphanUuids": [],
            "paymentDocs": 0,
        },
    )

    # 24 factura sin campos requeridos
    add(
        "24-campos-faltantes",
        "Factura CFDI 4.0 sin RFC del receptor ni Total.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1, include_receptor=False, include_total=False),
        },
        {
            "invoices": [],
            "alertCodes": ["R01:CAMPOS_FALTANTES"],
            "fileErrors": ["factura.xml"],
            "orphanUuids": [],
            "paymentDocs": 0,
        },
    )

    # 25 USD pagada en MXN con equivalencia (SAT: ImpPagado / EquivalenciaDR)
    add(
        "25-moneda-usd-pago-mxn",
        "Factura USD pagada con REP en MXN usando EquivalenciaDR (USD por MXN, 10 decimales); la conversión SAT divide ImpPagado / EquivalenciaDR.",
        {
            "factura.xml": invoice_xml(
                uuid_value=inv1, subtotal="1000.00", total="1000.00", moneda="USD",
                tipo_cambio="17.5", iva=False,
                conceptos=[{"descripcion": "Servicio en dólares", "cantidad": "1", "valor": "1000.00", "importe": "1000.00", "base": "1000.00", "iva_importe": "0.00", "tasa": "0.000000"}],
            ),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        moneda="MXN", tipo_cambio="1", monto="17500.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, moneda_dr="USD", equivalencia="0.0571428571",
                                saldo_ant="1000.00", pagado="1000.00", insoluto="0.00", objeto_imp="01",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "1000.00", "saldo": "0.00", "moneda": "USD"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 26 monto del pago no coincide con doctos
    add(
        "26-pago-monto-mismatch",
        "Pago.Monto (11000) no coincide con la suma de ImpPagado de sus doctos (11600).",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1, monto_total="11000.00", pagos=[pago_xml(monto="11000.00", doctos=[docto_xml(id_documento=inv1)])]),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R10:TOTALES_INCONSISTENTES"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 27 ImpPagado excede ImpSaldoAnt pero no el total
    add(
        "27-imp-pagado-excede-saldo-ant",
        "ImpPagado mayor que ImpSaldoAnt y saldo anterior inconsistente con el total.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="5000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=1, saldo_ant="3000.00",
                                pagado="5000.00", insoluto="-2000.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "REVISAR", "pagado": "5000.00", "saldo": "6600.00", "moneda": "MXN"}],
            "alertCodes": ["R07:PARCIALIDAD_ORDEN", "R08:PAGO_EXCEDE_SALDO"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 28 parcialidad pendiente legitima
    add(
        "28-parcial-pendiente",
        "Factura con una parcialidad válida y saldo pendiente sin alertas.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(
                uuid_value=rep1,
                pagos=[
                    pago_xml(
                        monto="5000.00",
                        doctos=[
                            docto_xml(
                                id_documento=inv1, num_parcialidad=1, saldo_ant="11600.00",
                                pagado="5000.00", insoluto="6600.00",
                            )
                        ],
                    )
                ],
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PARCIAL", "pagado": "5000.00", "saldo": "6600.00", "moneda": "MXN"}],
            "alertCodes": [],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 29 egreso sin relacion
    add(
        "29-egreso-sin-relacion",
        "Nota de crédito sin CfdiRelacionados: se avisa para revisión.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1),
            "nota_credito.xml": invoice_xml(
                uuid_value=nc1, tipo="E", serie="NC", folio="502",
                subtotal="1000.00", total="1160.00", metodo_pago="PUE", forma_pago="30",
            ),
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R12:NOTA_CREDITO_SIN_RELACION"],
            "fileErrors": [],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    # 30 XML con raiz invalida
    add(
        "30-xml-invalido",
        "Archivo XML con raíz distinta de Comprobante; se ignora con alerta.",
        {
            "factura.xml": invoice_xml(uuid_value=inv1),
            "rep.xml": rep_xml(uuid_value=rep1),
            "invalido.xml": '<?xml version="1.0"?><otroDocumento><dato>sin comprobante</dato></otroDocumento>',
        },
        {
            "invoices": [{"uuid": inv1, "status": "PAGADA", "pagado": "11600.00", "saldo": "0.00", "moneda": "MXN"}],
            "alertCodes": ["R01:XML_INVALIDO"],
            "fileErrors": ["invalido.xml"],
            "orphanUuids": [],
            "paymentDocs": 1,
        },
    )

    return cases


def main() -> int:
    check = "--check" in sys.argv
    cases = build_cases()
    assert len(cases) == 30, f"se esperan 30 casos, hay {len(cases)}"

    manifest = {
        "generated_by": "fixtures/generate.py",
        "synthetic_only": True,
        "tolerance": TOL,
        "cases": [],
    }

    def remap_text(text: str, idx: int) -> str:
        mapping = {
            "10000000-0000-4000-8000-000000000001": f"10{idx:03d}000-0000-4000-8000-000000000001",
            "10000000-0000-4000-8000-000000000002": f"10{idx:03d}000-0000-4000-8000-000000000002",
            "10000000-0000-4000-8000-000000000003": f"10{idx:03d}000-0000-4000-8000-000000000003",
            "20000000-0000-4000-8000-000000000001": f"20{idx:03d}000-0000-4000-8000-000000000001",
            "20000000-0000-4000-8000-000000000002": f"20{idx:03d}000-0000-4000-8000-000000000002",
            "20000000-0000-4000-8000-000000000003": f"20{idx:03d}000-0000-4000-8000-000000000003",
            "30000000-0000-4000-8000-000000000001": f"30{idx:03d}000-0000-4000-8000-000000000001",
            "99999999-9999-4999-8999-999999999999": f"99{idx:03d}999-9999-4999-8999-999999999999",
        }
        for old, new in mapping.items():
            text = text.replace(old, new)
        return text

    def remap_obj(obj, idx: int):
        if isinstance(obj, str):
            return remap_text(obj, idx)
        if isinstance(obj, list):
            return [remap_obj(x, idx) for x in obj]
        if isinstance(obj, dict):
            return {k: remap_obj(v, idx) for k, v in obj.items()}
        return obj

    rendered: dict[str, str] = {}
    for idx, case in enumerate(cases, start=1):
        for name, content in case["files"].items():
            content = remap_text(content, idx)
            rendered[f"{case['id']}/{name}"] = content
            if not content.lstrip().startswith("<"):
                raise ValueError(f"contenido no XML en {case['id']}/{name}")
        manifest["cases"].append(
            {
                "id": case["id"],
                "description": case["description"],
                "files": [f"{case['id']}/{name}" for name in case["files"].keys()],
                "expected": remap_obj(case["expected"], idx),
            }
        )

    if check:
        ok = True
        for rel, content in rendered.items():
            p = XML_DIR / rel
            if not p.exists() or p.read_text(encoding="utf-8") != content:
                print(f"DESACTUALIZADO: {rel}")
                ok = False
        existing = {str(p.relative_to(XML_DIR)) for p in XML_DIR.glob("*/*.xml")}
        if existing != set(rendered):
            print("Archivos extra/faltantes:", existing ^ set(rendered))
            ok = False
        current = json.loads(MANIFEST.read_text(encoding="utf-8")) if MANIFEST.exists() else None
        if current != manifest:
            print("manifest.json desactualizado")
            ok = False
        print("FIXTURES OK" if ok else "FIXTURES DESACTUALIZADOS")
        return 0 if ok else 1

    if XML_DIR.exists():
        shutil.rmtree(XML_DIR)
    for rel, content in sorted(rendered.items()):
        p = XML_DIR / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(content, encoding="utf-8")
    MANIFEST.write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Generados {len(cases)} casos, {len(rendered)} archivos XML y manifest.json")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
