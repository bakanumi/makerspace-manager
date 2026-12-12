import { XMLParser } from "fast-xml-parser";
import { extractXml } from "@stackforge-eu/factur-x";

export type ParsedParty = { name: string | null; address: string | null; taxId: string | null };

export type ParsedInvoice = {
  syntax: "CII" | "UBL";
  isCreditNote: boolean;
  number: string | null;
  issueDate: string | null; // JJJJ-MM-TT
  dueDate: string | null;
  currency: string | null;
  seller: ParsedParty;
  buyer: ParsedParty;
  lines: {
    name: string;
    quantity: number | null;
    unitPrice: number | null;
    total: number | null;
    vatPercent: number | null;
  }[];
  net: number | null;
  tax: number | null;
  gross: number | null;
  payable: number | null;
  iban: string | null;
  paymentReference: string | null;
  notes: string[];
};

export type ParsedUpload = {
  mimeType: "application/pdf" | "application/xml";
  format: "ZUGFeRD / Factur-X" | "XRechnung / CII" | "XRechnung / UBL" | "PDF ohne XML" | "XML unbekannt";
  xml: string | null;
  invoice: ParsedInvoice | null;
};

/* eslint-disable @typescript-eslint/no-explicit-any -- XML-Baum ohne festes Schema */
type Node = any;

const parser = new XMLParser({
  removeNSPrefix: true,
  ignoreAttributes: false,
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: true,
});

const list = (node: Node): Node[] => (node === undefined ? [] : Array.isArray(node) ? node : [node]);
const first = (node: Node): Node => list(node)[0];

/** Folgt einem Pfad, bei wiederholten Elementen jeweils dem ersten */
function at(node: Node, path: string): Node {
  return path.split(".").reduce((current, key) => first(current)?.[key], node);
}

function text(node: Node): string | null {
  const value = first(node);
  if (value === undefined || value === null) return null;
  const raw = typeof value === "object" ? value["#text"] : value;
  return raw === undefined || raw === "" ? null : String(raw);
}

function num(node: Node): number | null {
  const value = text(node);
  if (value === null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** JJJJMMTT (CII) oder JJJJ-MM-TT (UBL) */
function date(node: Node): string | null {
  const value = text(node);
  if (!value) return null;
  const match = value.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
  if (!match) return null;
  const iso = `${match[1]}-${match[2]}-${match[3]}`;
  return Number.isNaN(Date.parse(iso)) ? null : iso;
}

const join = (...parts: (string | null)[]) => parts.filter(Boolean).join(", ") || null;

function ciiParty(party: Node): ParsedParty {
  const address = at(party, "PostalTradeAddress");
  return {
    name: text(at(party, "Name")),
    address: join(
      text(at(address, "LineOne")),
      [text(at(address, "PostcodeCode")), text(at(address, "CityName"))].filter(Boolean).join(" ") || null,
      text(at(address, "CountryID"))
    ),
    taxId: list(first(party)?.SpecifiedTaxRegistration)
      .map((r) => text(r.ID))
      .filter(Boolean)
      .join(" / ") || null,
  };
}

/** CII (ZUGFeRD 2.x, XRechnung) und das ältere ZUGFeRD 1.0 */
function parseCii(root: Node): ParsedInvoice {
  const document = root.ExchangedDocument ?? root.HeaderExchangedDocument;
  const trade = root.SupplyChainTradeTransaction ?? root.SpecifiedSupplyChainTradeTransaction;
  const agreement = first(trade?.ApplicableHeaderTradeAgreement ?? trade?.ApplicableSupplyChainTradeAgreement);
  const settlement = first(
    trade?.ApplicableHeaderTradeSettlement ?? trade?.ApplicableSupplyChainTradeSettlement
  );
  const sums = first(
    settlement?.SpecifiedTradeSettlementHeaderMonetarySummation ??
      settlement?.SpecifiedTradeSettlementMonetarySummation
  );

  const lines = list(trade?.IncludedSupplyChainTradeLineItem).map((item) => {
    const agree = item.SpecifiedLineTradeAgreement ?? item.SpecifiedSupplyChainTradeAgreement;
    const delivery = item.SpecifiedLineTradeDelivery ?? item.SpecifiedSupplyChainTradeDelivery;
    const settle = item.SpecifiedLineTradeSettlement ?? item.SpecifiedSupplyChainTradeSettlement;
    return {
      name: text(at(item, "SpecifiedTradeProduct.Name")) ?? "Position",
      quantity: num(at(delivery, "BilledQuantity")),
      unitPrice: num(at(agree, "NetPriceProductTradePrice.ChargeAmount")),
      total: num(
        at(settle, "SpecifiedTradeSettlementLineMonetarySummation.LineTotalAmount") ??
          at(settle, "SpecifiedTradeSettlementMonetarySummation.LineTotalAmount")
      ),
      vatPercent: num(
        at(settle, "ApplicableTradeTax.RateApplicablePercent") ??
          at(settle, "ApplicableTradeTax.ApplicablePercent")
      ),
    };
  });

  const typeCode = text(at(document, "TypeCode"));
  return {
    syntax: "CII",
    isCreditNote: typeCode === "381",
    number: text(at(document, "ID")),
    issueDate: date(at(document, "IssueDateTime.DateTimeString")),
    dueDate: date(at(settlement, "SpecifiedTradePaymentTerms.DueDateDateTime.DateTimeString")),
    currency: text(at(settlement, "InvoiceCurrencyCode")),
    seller: ciiParty(at(agreement, "SellerTradeParty")),
    buyer: ciiParty(at(agreement, "BuyerTradeParty")),
    lines,
    net: num(at(sums, "TaxBasisTotalAmount")),
    tax: num(at(sums, "TaxTotalAmount")),
    gross: num(at(sums, "GrandTotalAmount")),
    payable: num(at(sums, "DuePayableAmount")),
    iban: text(
      at(settlement, "SpecifiedTradeSettlementPaymentMeans.PayeePartyCreditorFinancialAccount.IBANID")
    ),
    paymentReference: text(at(settlement, "PaymentReference")),
    notes: list(first(document)?.IncludedNote)
      .map((n) => text(n.Content))
      .filter((n): n is string => !!n),
  };
}

function ublParty(wrapper: Node): ParsedParty {
  const party = at(wrapper, "Party");
  const address = at(party, "PostalAddress");
  return {
    name: text(at(party, "PartyLegalEntity.RegistrationName")) ?? text(at(party, "PartyName.Name")),
    address: join(
      text(at(address, "StreetName")),
      [text(at(address, "PostalZone")), text(at(address, "CityName"))].filter(Boolean).join(" ") || null,
      text(at(address, "Country.IdentificationCode"))
    ),
    taxId: list(first(party)?.PartyTaxScheme)
      .map((s) => text(s.CompanyID))
      .filter(Boolean)
      .join(" / ") || null,
  };
}

function parseUbl(root: Node, isCreditNote: boolean): ParsedInvoice {
  const sums = at(root, "LegalMonetaryTotal");
  const lines = list(isCreditNote ? root.CreditNoteLine : root.InvoiceLine).map((line) => ({
    name: text(at(line, "Item.Name")) ?? "Position",
    quantity: num(isCreditNote ? line.CreditedQuantity : line.InvoicedQuantity),
    unitPrice: num(at(line, "Price.PriceAmount")),
    total: num(line.LineExtensionAmount),
    vatPercent: num(at(line, "Item.ClassifiedTaxCategory.Percent")),
  }));

  return {
    syntax: "UBL",
    isCreditNote: isCreditNote || text(root.InvoiceTypeCode) === "381",
    number: text(root.ID),
    issueDate: date(root.IssueDate),
    dueDate: date(root.DueDate) ?? date(at(root, "PaymentMeans.PaymentDueDate")),
    currency: text(root.DocumentCurrencyCode),
    seller: ublParty(root.AccountingSupplierParty),
    buyer: ublParty(root.AccountingCustomerParty),
    lines,
    net: num(at(sums, "TaxExclusiveAmount")),
    tax: num(at(root, "TaxTotal.TaxAmount")),
    gross: num(at(sums, "TaxInclusiveAmount")),
    payable: num(at(sums, "PayableAmount")),
    iban: text(at(root, "PaymentMeans.PayeeFinancialAccount.ID")),
    paymentReference: text(at(root, "PaymentMeans.PaymentID")),
    notes: list(root.Note)
      .map((n) => text(n))
      .filter((n): n is string => !!n),
  };
}

export function parseInvoiceXml(xml: string): ParsedInvoice | null {
  try {
    const tree = parser.parse(xml);
    const cii = first(tree.CrossIndustryInvoice ?? tree.CrossIndustryDocument);
    if (cii) return parseCii(cii);
    if (tree.Invoice) return parseUbl(first(tree.Invoice), false);
    if (tree.CreditNote) return parseUbl(first(tree.CreditNote), true);
    return null;
  } catch {
    return null;
  }
}

/** Zeichensatz aus BOM bzw. XML-Deklaration berücksichtigen */
function decodeXml(bytes: Uint8Array): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const head = new TextDecoder("latin1").decode(bytes.slice(0, 200));
  const encoding = head.match(/encoding=["']([\w-]+)["']/)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(encoding).decode(bytes);
  } catch {
    return new TextDecoder("utf-8").decode(bytes);
  }
}

/** Liest eine hochgeladene Datei. null = weder PDF noch XML. */
export async function parseUpload(bytes: Uint8Array): Promise<ParsedUpload | null> {
  const start = new TextDecoder("latin1").decode(bytes.slice(0, 5));

  if (start === "%PDF-") {
    let xml: string | null = null;
    try {
      xml = (await extractXml(bytes)).xml;
    } catch {
      // normales PDF ohne eingebettete Rechnung
    }
    return {
      mimeType: "application/pdf",
      format: xml ? "ZUGFeRD / Factur-X" : "PDF ohne XML",
      xml,
      invoice: xml ? parseInvoiceXml(xml) : null,
    };
  }

  const xml = decodeXml(bytes).replace(/^﻿/, "");
  if (!xml.trimStart().startsWith("<")) return null;
  const invoice = parseInvoiceXml(xml);
  return {
    mimeType: "application/xml",
    format: !invoice ? "XML unbekannt" : invoice.syntax === "CII" ? "XRechnung / CII" : "XRechnung / UBL",
    xml,
    invoice,
  };
}
