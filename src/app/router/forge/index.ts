import {
  listForgeProducts,
  createForgeProduct,
  updateForgeProduct,
  deleteForgeProduct,
  getForgeProductUsage,
  archiveForgeProduct,
  restoreForgeProduct,
} from "./products";
import {
  listForgeProposals,
  getForgeProposal,
  createForgeProposal,
  updateForgeProposal,
  deleteForgeProposal,
  getForgeProposalPublic,
  getNextForgeProposalNumber,
  trackProposalView,
} from "./proposals";
import {
  listForgeContracts,
  createForgeContract,
  updateForgeContract,
  deleteForgeContract,
} from "./contracts";
import {
  listForgeTemplates,
  createForgeTemplate,
  updateForgeTemplate,
  deleteForgeTemplate,
} from "./templates";
import { getForgeSettings, updateForgeClosingSettings, updateForgeProposalLook, updateForgeQuoteSettings, updateForgeSettings } from "./settings";
import { importForgeProductsSheet } from "./products-import";
import { getForgeNoticeNumbers, listForgeEventRules, saveForgeEventRule, saveForgeNoticeNumbers } from "./event-rules";
import { approveForgeQuote, listForgeQuotes, sendForgeQuoteToClient, syncForgeServiceOrder } from "./quotes";
import { lookupSaleClient, registerSale } from "./sales";
import { listSaleReceipts } from "./sale-receipts";
import { getForgeDashboard } from "./dashboard";
import { acceptProposalAsContract } from "./accept-proposal";
import { rejectPublicProposal } from "./reject-proposal";
import {
  listForgePriceItems,
  createForgePriceItem,
  updateForgePriceItem,
  deleteForgePriceItem,
  listForgePriceSuggestions,
  reviewForgePriceSuggestion,
} from "./price-catalog";
import {
  listForgeSimulations,
  getForgeSimulation,
  createForgeSimulation,
  updateForgeSimulation,
  deleteForgeSimulation,
  convertSimulationToProposal,
} from "./simulations";

export const forgeRouter = {
  products: {
    list: listForgeProducts,
    create: createForgeProduct,
    update: updateForgeProduct,
    delete: deleteForgeProduct,
    usage: getForgeProductUsage,
    archive: archiveForgeProduct,
    restore: restoreForgeProduct,
    importSheet: importForgeProductsSheet,
  },
  proposals: {
    list: listForgeProposals,
    get: getForgeProposal,
    create: createForgeProposal,
    update: updateForgeProposal,
    delete: deleteForgeProposal,
    nextNumber: getNextForgeProposalNumber,
    getPublic: getForgeProposalPublic,
    trackProposalView: trackProposalView,
    acceptAsContract: acceptProposalAsContract,
    reject: rejectPublicProposal,
  },
  sales: {
    lookupClient: lookupSaleClient,
    register: registerSale,
    listReceipts: listSaleReceipts,
  },
  contracts: {
    list: listForgeContracts,
    create: createForgeContract,
    update: updateForgeContract,
    delete: deleteForgeContract,
  },
  templates: {
    list: listForgeTemplates,
    create: createForgeTemplate,
    update: updateForgeTemplate,
    delete: deleteForgeTemplate,
  },
  settings: {
    get: getForgeSettings,
    update: updateForgeSettings,
    updateProposalLook: updateForgeProposalLook,
    updateQuote: updateForgeQuoteSettings,
    updateClosing: updateForgeClosingSettings,
  },
  /** O que acontece quando a proposta muda: coluna, tag e avisos (spec 0175). */
  eventRules: {
    list: listForgeEventRules,
    save: saveForgeEventRule,
    getNumbers: getForgeNoticeNumbers,
    saveNumbers: saveForgeNoticeNumbers,
  },
  /** Orçamentos com custo e margem (spec 0161). */
  quotes: {
    list: listForgeQuotes,
    sendToClient: sendForgeQuoteToClient,
    approve: approveForgeQuote,
    syncServiceOrder: syncForgeServiceOrder,
  },
  dashboard: {
    get: getForgeDashboard,
  },
  priceCatalog: {
    listItems: listForgePriceItems,
    createItem: createForgePriceItem,
    updateItem: updateForgePriceItem,
    deleteItem: deleteForgePriceItem,
    listSuggestions: listForgePriceSuggestions,
    reviewSuggestion: reviewForgePriceSuggestion,
  },
  simulations: {
    list: listForgeSimulations,
    get: getForgeSimulation,
    create: createForgeSimulation,
    update: updateForgeSimulation,
    delete: deleteForgeSimulation,
    convertToProposal: convertSimulationToProposal,
  },
};
