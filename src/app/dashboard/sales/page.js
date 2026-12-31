'use client';

import { useState, useEffect, useMemo, Suspense, useRef, useCallback, forwardRef } from 'react';
import { formatDatePK, formatDateTimePK, formatTimePK, getCreatedByName, getPkDateString } from '@/lib/date-helper';
import { useSearchParams, useRouter } from 'next/navigation';
import DashboardLayout from '../components/dashboard-layout';
import DateFilterInput from '../components/date-filter-input';
import { usePinAuth } from '../../hooks/usePinAuth';
import BiometricAuthDialog from '../components/BiometricAuthDialog';
import { openAccountLedgerTab, FINANCE_LEDGER_PATH, notifyLedgerDataChanged } from '@/lib/ledger-tabs';
import { resolveCashAccountForUser, isUsingLinkedUserCashAccount } from '@/lib/user-cash-account';
import {
  formatCustomerPhoneDisplay,
  formatWhatsAppPhone,
  resolveCustomerWhatsAppPhone,
} from '@/lib/whatsapp-local';
import {
  matchSearchPattern,
  filterCustomerDropdown,
  filterProductDropdown,
  createUniversalFilter,
} from '@/lib/dropdown-search';

// Material-UI imports
import {
  Box,
  Container,
  Typography,
  Button,
  TextField,
  Card,
  CardContent,
  Grid,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Autocomplete,
  Chip,
  InputAdornment,
  Stack,
  Alert,
  Snackbar,
  CircularProgress,
  LinearProgress,
  Tooltip,
  Popper,
  Fade,
  Avatar,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider,
  Pagination,
  Switch,
  Checkbox,
  FormControlLabel
} from '@mui/material';

import {
  Add as AddIcon,
  Search as SearchIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Visibility as VisibilityIcon,
  ShoppingCart as ShoppingCartIcon,
  Receipt as ReceiptIcon,
  Print as PrintIcon,
  FileDownload as DownloadIcon,
  History as HistoryIcon,
  AttachMoney as AttachMoneyIcon,
  TrendingDown as TrendingDownIcon,
  Inventory as PackageIcon,
  Clear as ClearIcon,
  Person as PersonIcon,
  FilterList as FilterIcon,
  MonetizationOn as MoneyIcon,
  Phone as PhoneIcon,
  Close as CloseIcon,
  LocationOn as MapPinIcon,
  Business as BusinessIcon,
  ListAlt as ListAltIcon,
  Info as InfoIcon,
  Save as SaveIcon,
  Label as TagIcon,
  CreditCard as CreditCardIcon,
  Translate as TranslateIcon,
  Description as NotesIcon,
  Folder as FolderIcon,
  FolderOpen as FolderOpenIcon,
  ArrowUpward as ArrowUpIcon,
  ArrowDownward as ArrowDownIcon,
  Wifi as WifiIcon,
  WifiOff as WifiOffIcon,
  Sync as SyncIcon,
  CloudUpload as CloudUploadIcon,
  ContentCut as CutterIcon,
  ContentCopy as ContentCopyIcon,
  WhatsApp as WhatsAppIcon,
  QrCode2 as QrCode2Icon,
} from '@mui/icons-material';

import { getOfflineSalesQueue, saveOfflineSale, syncOfflineSalesQueue } from '@/lib/offline-sales-helper';
import { BRAND, COMPANY } from '@/lib/brand-theme';
import { calculateGlassDimensions, getProductFormula, parseSizeDetails, parseAddonsFromSizeString } from '@/lib/glass-formula';
import ProductFormModal from '@/components/products/ProductFormModal';
import CutterManagerModal from '@/components/cutters/CutterManagerModal';
import AddonPickerModal from '@/components/addons/AddonPickerModal';
import DuplicateRowDialog from '@/components/common/DuplicateRowDialog';
import { handleGridKeyDown, gridNavProps } from '@/lib/grid-keyboard-nav';
import CommercialInvoiceReceipt, { expandInvoiceLineItems } from '@/components/invoices/CommercialInvoiceReceipt';
import { printDirectBillLabels } from '@/lib/print-glass-label';
import { printReceiptReport, downloadReceiptPdf } from '@/lib/invoice-report-service';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import {
  fetchSalesForReturnInvoicePicker,
  normalizeReturnForReceipt,
  resolveSaleReturnReceiptAmounts,
  buildReturnDetailsFromCart,
  buildCartItemSizeString,
  getLinkedOriginalSaleId,
} from './components/sale-utils';

const INVOICE_STORE_PHONE_LINE = `Ph:- ${(COMPANY.phones || ['0302-2133218', '0347-7743218']).filter(Boolean).join(', ')}`;

const parseLoadedBillCharges = (sourceBill = {}) => {
  const rawRef = String(sourceBill?.reference || sourceBill?.notes || '');
  const hwMatch = rawRef.match(/\[Hardware:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
  const fitAmtMatch = rawRef.match(/\[Fitter\s+Amount:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
  const fitTagMatch = rawRef.match(/\[Fitter:\s*[^\]]*\(\s*Rs\.?\s*([0-9.]+)\s*\)\s*\]/i);
  const fitDirectMatch = rawRef.match(/\[Fitter:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
  const cutterAmtMatch = rawRef.match(/\[Cutter:\s*[^\]]*\(\s*Rs\.?\s*([0-9.]+)\s*\)\s*\]/i);
  const dcMatch = rawRef.match(/\[DC:\s*([^\]]+)\]/i);

  const fitterDetailsTotal = Array.isArray(sourceBill?.fitter_details)
    ? sourceBill.fitter_details.reduce((s, f) => s + (parseFloat(f?.amount || 0) || 0), 0)
    : 0;
  const transportDetailsTotal = Array.isArray(sourceBill?.transport_details)
    ? sourceBill.transport_details.reduce((s, t) => s + (parseFloat(t?.amount || 0) || 0), 0)
    : 0;

  const labour = parseFloat(sourceBill?.labour_charges ?? sourceBill?.labour ?? 0) || 0;
  const discount = parseFloat(sourceBill?.discount ?? 0) || 0;
  const deliveryCharges =
    (parseFloat(sourceBill?.shipping_amount ?? sourceBill?.delivery_charges ?? 0) || 0) ||
    transportDetailsTotal;
  const fittingCharges =
    (parseFloat(sourceBill?.fitting_charges ?? sourceBill?.fitter_amount ?? 0) || 0) ||
    fitterDetailsTotal ||
    (fitAmtMatch ? (parseFloat(fitAmtMatch[1]) || 0) : 0) ||
    (fitTagMatch ? (parseFloat(fitTagMatch[1]) || 0) : 0) ||
    (fitDirectMatch ? (parseFloat(fitDirectMatch[1]) || 0) : 0);
  const hardware =
    (parseFloat(sourceBill?.hardware_amount ?? sourceBill?.hardware ?? 0) || 0) ||
    (hwMatch ? (parseFloat(hwMatch[1]) || 0) : 0);
  const cutterAmount =
    (parseFloat(sourceBill?.cutter_amount ?? sourceBill?.cutter_charges ?? 0) || 0) ||
    (cutterAmtMatch ? (parseFloat(cutterAmtMatch[1]) || 0) : 0);
  const dcNo = sourceBill?.dc_no || (dcMatch ? dcMatch[1].trim() : '');

  const cleanedNotes = rawRef
    .replace(/\s*\[Hardware:[^\]]*\]/gi, '')
    .replace(/\s*\[Fitter(?:\s+Amount)?:[^\]]*\]/gi, '')
    .replace(/\s*\[DC:[^\]]*\]/gi, '')
    .replace(/\s*\[(?:Retail|Whole\s*sale|Direct\s+Tempered)\]/gi, '')
    .trim();

  return {
    labour,
    discount,
    deliveryCharges,
    fittingCharges,
    hardware,
    cutterAmount,
    dcNo,
    cleanedNotes,
  };
};

// Sale-page "below cost" check must use exact cost rate from latest purchase records:
// - Tempered (isTempered = true/1) → pro_temp_cost_price (fallback to simple cost if not yet purchased as tempered)
// - Simple (isTempered = false/0) → pro_simple_cost_price / pro_cost_price
const getProductCostPrice = (product, isTempered = false) => {
  if (!product) return 0;
  const tempFlag = isTempered === true || Number(isTempered) === 1;
  if (tempFlag) {
    const tempCostVal = parseFloat(product.pro_temp_cost_price ?? product.temp_cost_price ?? 0);
    if (Number.isFinite(tempCostVal) && tempCostVal > 0) return tempCostVal;
  }
  const costPriceVal = parseFloat(product.pro_simple_cost_price ?? product.pro_cost_price ?? product.cost_price ?? 0);
  return Number.isFinite(costPriceVal) && costPriceVal > 0 ? costPriceVal : 0;
};

const findCatalogProduct = (catalog, proId) => {
  const id = Number(proId);
  if (!Number.isFinite(id)) return null;
  return (catalog || []).find((p) => Number(p.pro_id) === id) || null;
};

const getCartLineCostRate = (cartRow, catalog) => {
  const isTemp = cartRow?.is_tempered === true || Number(cartRow?.is_tempered) === 1;
  const fromCatalog = getProductCostPrice(findCatalogProduct(catalog, cartRow?.pro_id), isTemp);
  if (fromCatalog > 0) return fromCatalog;
  return getProductCostPrice(cartRow, isTemp);
};

function buildSaleReceiptBill({
  saleId = null,
  billNumber = null,
  formSelectedCustomer,
  finalPaymentTotal,
  grandTotal,
  paymentData,
  cashAmount,
  bankAmount,
  advancePayment = 0,
  selectedBankAccount,
  totalShippingAmount,
  billType,
  billPriceType = 'Retail',
  cartItems,
  createdAt,
  labourChargesValue,
  previousBalance = null,
}) {
  const prevBalance = previousBalance !== null && previousBalance !== undefined
    ? parseFloat(previousBalance)
    : parseFloat(formSelectedCustomer?.cus_balance || 0);
  return {
    sale_id: saleId,
    bill_number: billNumber,
    cus_id: formSelectedCustomer?.cus_id,
    total_amount: grandTotal,
    discount: parseFloat(paymentData.discount) || 0,
    payment: finalPaymentTotal,
    payment_type: cashAmount > 0 && bankAmount > 0 ? 'SPLIT' : bankAmount > 0 ? 'BANK_TRANSFER' : 'CASH',
    cash_payment: cashAmount,
    bank_payment: bankAmount,
    advance_payment: advancePayment,
    previous_balance: prevBalance,
    previous_customer_balance: prevBalance,
    bank_title: selectedBankAccount?.cus_name || null,
    shipping_amount: totalShippingAmount,
    loader_amount: totalShippingAmount,
    bill_type: billType || 'BILL',
    bill_price_type: billPriceType,
    reference: paymentData.notes || null,
    created_at: createdAt || new Date().toISOString(),
    customer: formSelectedCustomer,
    sale_details: (cartItems || []).map((product, index) => {
      const sNo = product.serial_no || (index + 1);
      let baseSize = product.is_general
        ? (`General: ${product.pro_title || 'General Item'}` + (product.comments ? ` - ${product.comments}` : ''))
        : (product.size || '');
      const addonItems = (product.selected_addons || []).map(a => {
        const name = a.name || a.addon?.name;
        const rate = parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || a.rate || 0)) || 0;
        return rate > 0 ? `${name} @ ${rate}` : name;
      }).filter(Boolean);
      if (addonItems.length > 0 && !baseSize.match(/\[(?:Ad-?Ons?|Addons?):/i)) {
        const addonsSummary = `[Ad-Ons: ${addonItems.join(', ')}]`;
        const commentMatch = baseSize.match(/\s*-\s*(.+)$/);
        if (commentMatch) {
          baseSize = baseSize.replace(/\s*-\s*(.+)$/, ` ${addonsSummary} - ${commentMatch[1]}`);
        } else {
          baseSize = baseSize ? `${baseSize} ${addonsSummary}` : addonsSummary;
        }
      }
      const finalSize = baseSize ? (baseSize.includes('[S#:') ? baseSize : `${baseSize} [S#: ${sNo}]`) : `[S#: ${sNo}]`;
      return {
        sale_detail_id: index + 1,
        serial_no: sNo,
        vehicle_no: String(sNo),
        size: finalSize,
        pro_id: product.pro_id,
        qnty: product.quantity,
        unit: 'PCS',
        unit_rate: product.effective_rate || product.rate,
        total_amount: product.amount,
        comments: product.comments || '',
        selected_addons: product.selected_addons || [],
        addons_rate: product.addons_rate || 0,
        addons_amount: product.addons_amount || 0,
        glass_rate: product.glass_rate || product.rate,
        glass_amount: product.glass_amount !== undefined ? product.glass_amount : (parseFloat(product.quantity || 0) * parseFloat(product.glass_rate || product.rate || 0)),
        product: { pro_title: product.pro_title || 'N/A' },
      };
    }),
    labour: parseFloat(paymentData.labour) || 0,
    labour_charges: labourChargesValue,
    cutter_amount: parseFloat(paymentData.cutterAmount) || 0,
    cutter_charges: parseFloat(paymentData.cutterAmount) || 0,
    cutter_name: paymentData.cutterName || null,
    fitting_charges: parseFloat(paymentData.fittingCharges) || 0,
    fitter_amount: parseFloat(paymentData.fittingCharges) || 0,
    dc_no: paymentData.dcNo || null,
    notes: paymentData.notes || '',
  };
}

/** Accurately resolves previous balance, current bill due, and running total balance without double counting */
function resolveSaleReceiptBalances(bill) {
  const currentDue = parseFloat(bill?.total_amount || 0) - parseFloat(bill?.payment || 0);
  if (bill?.previous_balance !== undefined && bill?.previous_balance !== null) {
    const prev = parseFloat(bill.previous_balance);
    return { prevBal: prev, currentDue, totalBal: prev - currentDue };
  }
  if (bill?.previous_customer_balance !== undefined && bill?.previous_customer_balance !== null) {
    const prev = parseFloat(bill.previous_customer_balance);
    return { prevBal: prev, currentDue, totalBal: prev - currentDue };
  }
  const postBal = parseFloat(bill?.customer?.cus_balance || 0);
  return { prevBal: postBal + currentDue, currentDue, totalBal: postBal };
}

/** Ink-saving outline print styling optimized for B&W & thermal printers (white background, bold black text & borders) */
const SALE_INVOICE_PRINT = {
  headerBg: '#ffffff',
  headerText: '#000000',
  border: '#000000',
  bodyText: '#000000',
  balanceTotalBg: '#e0e0e0',
  balanceTotalText: '#000000',
  grandTotalBg: '#e0e0e0',
};

const SALE_PRODUCT_LIST_LIMIT = 50;

const SALE_CUSTOMER_LIST_LIMIT = 50;

function filterSaleProducts(options, { inputValue }) {
  return filterProductDropdown(options, { inputValue }, SALE_PRODUCT_LIST_LIMIT);
}

function filterSaleCustomers(options, { inputValue }) {
  return filterCustomerDropdown(options, { inputValue }, SALE_CUSTOMER_LIST_LIMIT);
}

function getFocusedAutocompleteOption() {
  const el = document.querySelector(
    '.MuiAutocomplete-popper .MuiAutocomplete-option.Mui-focused, .MuiAutocomplete-popper .MuiAutocomplete-option[aria-selected="true"]'
  );
  if (!el) return null;
  const idx = Number.parseInt(el.getAttribute('data-option-index'), 10);
  return Number.isFinite(idx) ? idx : null;
}

function commitDropdownOnTab(e, highlighted, applyValue, focusNext) {
  if (e.shiftKey || (e.key !== 'Tab' && e.key !== 'Enter')) return false;
  e.preventDefault();
  e.stopPropagation();
  if (highlighted) applyValue(highlighted);
  window.setTimeout(() => {
    const el = typeof focusNext === 'function' ? focusNext() : document.querySelector(focusNext);
    if (!el) return;
    el.focus();
    if (typeof el.select === 'function') el.select();
  }, 0);
  return true;
}

/** Sale entry screen only — limit Customer Type filter to these categories (display order) */
const SALE_PAGE_CUSTOMER_TYPE_RULES = [
  { label: 'Walk in Customer', match: /walk\s*in?\s*cust/i },
  { label: 'Factories', match: /^factories?$/i },
  { label: 'Sarya Shop', match: /sarya\s*shops?/i },
  { label: 'Bloak', match: /^bloak$|^block$/i },
  { label: 'Solar', match: /^solar$/i },
  { label: 'Cement', match: /^cement$/i },
  { label: 'Welders', match: /^welders?$/i },
  { label: 'Homes', match: /^homes?$/i },
];

function filterSalePageCustomerTypes(allTypes) {
  if (!Array.isArray(allTypes)) return [];
  const picked = [];
  for (let order = 0; order < SALE_PAGE_CUSTOMER_TYPE_RULES.length; order += 1) {
    const rule = SALE_PAGE_CUSTOMER_TYPE_RULES[order];
    const found = allTypes.find((t) => rule.match.test(String(t.cus_type_title || '').trim()));
    if (found && !picked.some((p) => p.cus_type_id === found.cus_type_id)) {
      picked.push(found);
    }
  }
  return picked;
}

function isCustomerAccount(customer, customerCategories = []) {
  if (!customer) return false;
  let catTitle = customer.customer_category?.cus_cat_title || '';
  if (!catTitle && Array.isArray(customerCategories) && customerCategories.length > 0 && customer.cus_category != null) {
    const cat = customerCategories.find((c) => Number(c.cus_cat_id) === Number(customer.cus_category));
    if (cat) catTitle = cat.cus_cat_title || '';
  }

  const normCat = (catTitle || '').trim().toLowerCase();
  const isCustomerCategory = (
    normCat === 'customer' ||
    normCat === 'walkin customer' ||
    normCat === 'walk in customer' ||
    normCat === 'walk-in customer' ||
    normCat === 'walkincustomer'
  );
  if (isCustomerCategory) return true;

  // Also match category ID if category list or known category IDs: ID 4 is "Customer", ID 5 is "Walkin Customer"
  const catId = Number(customer.cus_category ?? customer.customer_category?.cus_cat_id);
  if (catId === 4 || catId === 5) return true;

  // Fallback for default walk-in customer account
  const custName = (customer.cus_name || '').trim().toLowerCase();
  if (custName === 'walkincustomer' || custName === 'walk in customer' || custName === 'walk-in customer' || Number(customer.cus_id) === 1) {
    return true;
  }

  return false;
}

function matchesCustomerType(customer, selectedType) {
  if (!selectedType) return true;
  if (!customer) return false;

  const targetTypeId = selectedType.cus_type_id ?? selectedType.id;
  const targetTitle = (selectedType.cus_type_title || selectedType.title || selectedType.name || '').trim().toLowerCase();

  const custTypeId = customer.cus_type ?? customer.customer_type?.cus_type_id;
  const custTypeTitle = (customer.customer_type?.cus_type_title || customer.cus_type_title || '').trim().toLowerCase();

  if (targetTypeId != null && custTypeId != null && Number(custTypeId) === Number(targetTypeId)) {
    return true;
  }

  if (targetTitle && custTypeTitle && targetTitle === custTypeTitle) {
    return true;
  }

  return false;
}

const EMPTY_PAYMENT_DATA = {
  cash: '',
  bank: '',
  bankAccountId: '',
  totalCashReceived: 0,
  advancePayment: 0,
  discount: '',
  labour: '',
  cutterAmount: '',
  deliveryCharges: '',
  fittingCharges: '',
  hardware: '',
  dcNo: '',
  notes: '',
  isLoadedOrder: false,
};

const normalizePaymentData = (data) => ({
  cash: data?.cash ?? EMPTY_PAYMENT_DATA.cash,
  bank: data?.bank ?? EMPTY_PAYMENT_DATA.bank,
  bankAccountId: data?.bankAccountId ?? EMPTY_PAYMENT_DATA.bankAccountId,
  totalCashReceived: data?.totalCashReceived ?? EMPTY_PAYMENT_DATA.totalCashReceived,
  advancePayment: data?.advancePayment ?? EMPTY_PAYMENT_DATA.advancePayment,
  discount: data?.discount ?? EMPTY_PAYMENT_DATA.discount,
  labour: data?.labour ?? EMPTY_PAYMENT_DATA.labour,
  cutterAmount: data?.cutterAmount ?? EMPTY_PAYMENT_DATA.cutterAmount,
  deliveryCharges: data?.deliveryCharges ?? EMPTY_PAYMENT_DATA.deliveryCharges,
  fittingCharges: data?.fittingCharges ?? EMPTY_PAYMENT_DATA.fittingCharges,
  hardware: data?.hardware ?? EMPTY_PAYMENT_DATA.hardware,
  dcNo: data?.dcNo ?? EMPTY_PAYMENT_DATA.dcNo,
  notes: data?.notes ?? EMPTY_PAYMENT_DATA.notes,
  isLoadedOrder: data?.isLoadedOrder ?? EMPTY_PAYMENT_DATA.isLoadedOrder,
});

const EMPTY_PRODUCT_FORM_DATA = {
  quantity: '',
  rate: '',
  amount: '',
  stock: '',
  crate: '',
  size: '',
  width_in: '',
  height_in: '',
  calc_width: '',
  calc_height: '',
  pieces: 1,
  comments: '',
  is_tempered: false,
  company_qnty: '',
  company_rate: '',
  selected_addons: [],
};

const normalizeProductFormData = (data) => ({
  quantity: data?.quantity ?? EMPTY_PRODUCT_FORM_DATA.quantity,
  rate: data?.rate ?? EMPTY_PRODUCT_FORM_DATA.rate,
  amount: data?.amount ?? EMPTY_PRODUCT_FORM_DATA.amount,
  stock: data?.stock ?? EMPTY_PRODUCT_FORM_DATA.stock,
  crate: data?.crate ?? EMPTY_PRODUCT_FORM_DATA.crate,
  size: data?.size ?? EMPTY_PRODUCT_FORM_DATA.size,
  width_in: data?.width_in ?? EMPTY_PRODUCT_FORM_DATA.width_in,
  height_in: data?.height_in ?? EMPTY_PRODUCT_FORM_DATA.height_in,
  calc_width: data?.calc_width ?? EMPTY_PRODUCT_FORM_DATA.calc_width,
  calc_height: data?.calc_height ?? EMPTY_PRODUCT_FORM_DATA.calc_height,
  pieces: data?.pieces ?? EMPTY_PRODUCT_FORM_DATA.pieces,
  comments: data?.comments ?? EMPTY_PRODUCT_FORM_DATA.comments,
  is_tempered: Boolean(data?.is_tempered),
  company_qnty: data?.company_qnty ?? EMPTY_PRODUCT_FORM_DATA.company_qnty,
  company_rate: data?.company_rate ?? EMPTY_PRODUCT_FORM_DATA.company_rate,
  selected_addons: Array.isArray(data?.selected_addons) ? data.selected_addons : [],
});

const EMPTY_CUSTOMER_FORM = {
  cus_name: '',
  cus_phone_no: '',
  cus_phone_no2: '',
  cus_address: '',
  cus_reference: '',
  cus_account_info: '',
  other: '',
  cus_category: '',
  cus_type: '',
  cus_balance: '',
  CNIC: '',
  NTN_NO: '',
  name_urdu: '',
  city_id: '',
};

const paymentInputValue = (value) => (value === 0 || value === '' || value == null ? '' : value);

const SALES_PAGE_CARD_SX = {
  borderRadius: '12px',
  border: '1px solid #dce3ed',
  boxShadow: '0 1px 4px rgba(15, 23, 42, 0.06)',
  bgcolor: '#ffffff',
  overflow: 'hidden',
};

const SALE_ENTRY_LABEL_SX = {
  mb: 0.75,
  fontWeight: 700,
  fontSize: '0.72rem',
  color: '#64748b',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  minHeight: 22,
  whiteSpace: 'nowrap',
};

const SALE_ENTRY_CONTROL_SX = {
  width: '100%',
  minWidth: 0,
  bgcolor: '#fff',
  '& .MuiInputBase-root': {
    height: 40,
    bgcolor: '#fff',
  },
  '& .MuiInputBase-input, & .MuiSelect-select': {
    fontSize: '0.875rem',
    py: 0,
  },
};

const SALE_ENTRY_CELL_SX = {
  minWidth: 0,
  width: '100%',
};

const SALE_ENTRY_ROW1_SX = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'minmax(0, 2.1fr) minmax(0, 1.05fr) minmax(0, 1.25fr) minmax(0, 0.95fr) minmax(0, 1.1fr)',
  },
  gap: { xs: 1.5, md: 1.5 },
  alignItems: 'end',
  width: '100%',
  mb: 2,
};

const SALE_ENTRY_ROW1_RETURN_SX = {
  ...SALE_ENTRY_ROW1_SX,
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'minmax(0, 1.9fr) minmax(0, 1.3fr) minmax(0, 1.2fr) minmax(0, 0.9fr) minmax(0, 1fr)',
  },
};

const SALE_ENTRY_ROW2_SX = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'minmax(0, 1.9fr) 74px minmax(0, 0.7fr) minmax(0, 0.7fr) minmax(0, 0.45fr) minmax(0, 0.68fr) minmax(0, 0.82fr) minmax(0, 0.85fr) minmax(0, 0.85fr) minmax(0, 0.95fr) 44px',
  },
  gap: { xs: 1.25, md: 1 },
  alignItems: 'end',
  width: '100%',
  mb: 1.5,
};

const SALE_ENTRY_ROW2_DT_SX = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, minmax(0, 1fr))',
    md: 'minmax(0, 1.65fr) 54px minmax(0, 0.56fr) minmax(0, 0.56fr) minmax(0, 0.38fr) minmax(0, 0.58fr) 68px 68px minmax(0, 0.78fr) minmax(0, 0.72fr) minmax(0, 0.68fr) minmax(0, 0.78fr) 42px',
  },
  gap: { xs: 1.25, md: 0.75 },
  alignItems: 'end',
  width: '100%',
  mb: 1.5,
};

const SALE_DROPDOWN_LINE = '1px solid #c5c5c5';
const SALE_CUSTOMER_DROPDOWN_GRID = '32px minmax(270px, 2.7fr) 110px minmax(100px, 1fr) 130px';

const saleDropdownRowStyle = (columns) => ({
  display: 'grid',
  gridTemplateColumns: columns,
  alignItems: 'stretch',
  width: '100%',
  padding: 0,
  margin: 0,
  minHeight: 32,
  borderBottom: SALE_DROPDOWN_LINE,
});

const saleDropdownCellStyle = {
  display: 'flex',
  alignItems: 'center',
  padding: '4px 8px',
  borderRight: SALE_DROPDOWN_LINE,
  minWidth: 0,
  boxSizing: 'border-box',
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontSize: 13,
};

const saleDropdownHeaderCell = {
  ...saleDropdownCellStyle,
  fontSize: 11,
  fontWeight: 800,
  color: '#1e3a5f',
  textTransform: 'uppercase',
  letterSpacing: '0.04em',
};

function SaleDropdownListbox({ columns, headers, props, listRef }) {
  const { children, ownerState, sx, className, style, slots, slotProps, ...other } = props;
  return (
    <ul
      ref={listRef}
      className={className}
      style={{
        listStyle: 'none',
        margin: 0,
        padding: 0,
        maxHeight: 320,
        overflow: 'auto',
        border: SALE_DROPDOWN_LINE,
        background: '#fff',
        ...style,
      }}
      {...other}
    >
      {headers.length > 0 && (
        <li
          role="presentation"
          aria-hidden
          style={{
            ...saleDropdownRowStyle(columns),
            position: 'sticky',
            top: 0,
            zIndex: 2,
            pointerEvents: 'none',
            background: '#d9e2f3',
          }}
        >
          {headers.map((label, i) => (
            <span
              key={label || `h-${i}`}
              style={{
                ...saleDropdownHeaderCell,
                borderRight: i === headers.length - 1 ? 'none' : SALE_DROPDOWN_LINE,
                justifyContent: label === '#' ? 'center' : label === 'Balance' ? 'flex-end' : 'flex-start',
                paddingRight: label === 'Balance' ? 10 : 8,
              }}
            >
              {label}
            </span>
          ))}
        </li>
      )}
      {children}
    </ul>
  );
}

const SaleCustomerDropdownListbox = forwardRef(function SaleCustomerDropdownListbox(props, ref) {
  return (
    <SaleDropdownListbox
      listRef={ref}
      props={props}
      columns={SALE_CUSTOMER_DROPDOWN_GRID}
      headers={['#', 'Name', 'Phone', 'Address', 'Balance']}
    />
  );
});

const SALE_DROPDOWN_POPPER_SX = {
  zIndex: 1400,
  '& .MuiPaper-root': {
    borderRadius: 0,
    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.18)',
    overflow: 'hidden',
  },
  '& .MuiAutocomplete-option': {
    padding: '0 !important',
    minHeight: '32px !important',
    alignItems: 'stretch',
  },
  '& .MuiAutocomplete-option:nth-of-type(even)': {
    backgroundColor: '#f3f3f3',
  },
  '& .MuiAutocomplete-option.Mui-focused, & .MuiAutocomplete-option[aria-selected="true"]': {
    backgroundColor: '#cde6f7 !important',
  },
};

const SALES_EXCEL_TABLE_SX = {
  minWidth: 1200,
  borderCollapse: 'collapse',
  '& .MuiTableCell-root': {
    border: '1px solid #cbd5e1',
    py: 0.65,
    px: 1.1,
    fontSize: '0.8125rem',
    lineHeight: 1.35,
  },
};

const SALES_EXCEL_HEAD_SX = {
  bgcolor: '#dce6f1',
  color: '#1e293b',
  fontWeight: 700,
  fontSize: '0.72rem',
  textTransform: 'uppercase',
  letterSpacing: '0.05em',
  whiteSpace: 'nowrap',
  position: 'sticky',
  top: 0,
  zIndex: 2,
  borderBottom: '2px solid #94a3b8 !important',
};

const SALES_NUM_CELL_SX = {
  textAlign: 'right',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontVariantNumeric: 'tabular-nums',
};

const SALES_FILTER_GRID = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, 1fr)',
    md: 'repeat(4, 1fr)',
  },
  gap: { xs: 1.5, md: 2 },
  width: '100%',
};

const SALES_FILTER_FIELD_SX = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px',
    bgcolor: '#fff',
    fontSize: '0.8125rem',
    '& fieldset': { borderColor: '#cbd5e1' },
    '&:hover fieldset': { borderColor: '#94a3b8' },
    '&.Mui-focused fieldset': {
      borderColor: BRAND.primary.blue,
      borderWidth: '1.5px',
    },
  },
  '& .MuiInputLabel-root': { fontSize: '0.8125rem', fontWeight: 500 },
};

const getBillTypeChipSx = (billType) => {
  const type = (billType || '').toUpperCase();
  if (type === 'SALE_RETURN') {
    return { bgcolor: '#ffe8f0', color: '#cc0644', border: '1px solid #ffb3c9' };
  }
  if (type === 'QUOTATION') {
    return { bgcolor: '#e8effd', color: '#1347c4', border: '1px solid #b8ccf7' };
  }
  return { bgcolor: '#e6fff4', color: '#00a868', border: '1px solid #99ebc9' };
};

let salesPageBootId = 0;
if (typeof window !== 'undefined') {
  window.__salesPageBootId = (window.__salesPageBootId ?? 0) + 1;
  salesPageBootId = window.__salesPageBootId;
}

function SalesPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { requireAuth, authDialogOpen, handleAuthSuccess, handleAuthCancel } = usePinAuth();

  // Network & Offline Queue state
  const [isOnline, setIsOnline] = useState(typeof window !== 'undefined' ? navigator.onLine : true);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const [isSyncingOffline, setIsSyncingOffline] = useState(false);

  // State management
  const [sales, setSales] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerTypes, setCustomerTypes] = useState([]);
  const [products, setProducts] = useState([]);
  const [productCategories, setProductCategories] = useState([]);
  const [productSubcategories, setProductSubcategories] = useState([]);
  const [stores, setStores] = useState([]);
  const [formulas, setFormulas] = useState([]);
  const [loading, setLoading] = useState(false);
  const [formRefLoading, setFormRefLoading] = useState(false);
  const [listLoading, setListLoading] = useState(true);
  const [savingBill, setSavingBill] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);

  const getCurrentUserId = () => {
    const raw = currentUser?.user_id ?? currentUser?.id;
    if (raw == null || raw === '') return null;
    const parsed = parseInt(raw, 10);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const u = JSON.parse(localStorage.getItem('user') || '{}');
        setCurrentUser(u);
      } catch (e) { }
    }
  }, []);

  // Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [filterBillType, setFilterBillType] = useState('');
  const [filterStore, setFilterStore] = useState('');
  const [filterPaymentType, setFilterPaymentType] = useState('');
  const [filterMinAmount, setFilterMinAmount] = useState('');
  const [filterMaxAmount, setFilterMaxAmount] = useState('');
  const [filterAmount, setFilterAmount] = useState('');
  const [filterBalanceStatus, setFilterBalanceStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [saleEntryDate, setSaleEntryDate] = useState(() => getPkDateString());
  const [filterItem, setFilterItem] = useState('');
  const [filterQuantity, setFilterQuantity] = useState('');
  const [filterNotes, setFilterNotes] = useState('');
  const [listPage, setListPage] = useState(1);
  const [listPageSize, setListPageSize] = useState(25);
  const [listTotal, setListTotal] = useState(0);
  const tableContainerRef = useRef(null);
  const [jumpToPage, setJumpToPage] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [debouncedItem, setDebouncedItem] = useState('');
  const [debouncedQuantity, setDebouncedQuantity] = useState('');
  const [debouncedNotes, setDebouncedNotes] = useState('');
  const [debouncedAmount, setDebouncedAmount] = useState('');
  const [debouncedMinAmount, setDebouncedMinAmount] = useState('');
  const [debouncedMaxAmount, setDebouncedMaxAmount] = useState('');
  const listAbortRef = useRef(null);
  const listFilterKeyRef = useRef('');

  // Bill view state
  const [viewBillDialog, setViewBillDialog] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);
  const [currentView, setCurrentView] = useState('list');
  const [hoveredSale, setHoveredSale] = useState(null);
  const [hoverPos, setHoverPos] = useState({ top: 0, left: 0 });

  // Screen Stack State
  const [screenStack, setScreenStack] = useState([]);
  const [currentScreenIndex, setCurrentScreenIndex] = useState(-1);
  const [showScreenIndicator, setShowScreenIndicator] = useState(false);

  // Track which data bundles have been loaded (avoid duplicate API calls)
  const dataLoadedRef = useRef({ list: false, form: false, listFilters: false, dialogLookups: false, customersFull: false });
  const formFetchInFlightRef = useRef(null);
  const lastBootIdRef = useRef(salesPageBootId);

  // Offline Auto-Sync Helpers & Event Listeners
  const refreshOfflineCount = useCallback(() => {
    setOfflineQueueCount(getOfflineSalesQueue().length);
  }, []);

  const triggerAutoSync = useCallback(async () => {
    if (typeof window === 'undefined') return;
    const queue = getOfflineSalesQueue();
    if (!queue || queue.length === 0) {
      refreshOfflineCount();
      return;
    }
    setIsSyncingOffline(true);
    try {
      const result = await syncOfflineSalesQueue((serverResult, offlineItem) => {
        console.log(`✅ Offline bill ${offlineItem.offlineId} synced to server as Sale #${serverResult.sale_id}`);
      });
      refreshOfflineCount();
      if (result.syncedCount > 0) {
        showSnackbar(`✅ ${result.syncedCount} offline bill(s) uploaded to server automatically!`, 'success');
        fetchData({ mode: 'list', silent: true });
      }
    } catch (e) {
      console.error('Error auto-syncing offline sales:', e);
    } finally {
      setIsSyncingOffline(false);
    }
  }, [refreshOfflineCount]);

  useEffect(() => {
    refreshOfflineCount();
    const handleOnline = () => {
      setIsOnline(true);
      showSnackbar('🌐 Internet connection restored! Syncing pending offline bills...', 'info');
      triggerAutoSync();
    };
    const handleOffline = () => {
      setIsOnline(false);
      showSnackbar('⚡ Offline mode active. New bills will be saved locally.', 'warning');
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Periodic sync check every 20 seconds
    const syncInterval = setInterval(() => {
      if (navigator.onLine && getOfflineSalesQueue().length > 0) {
        triggerAutoSync();
      }
    }, 20000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      clearInterval(syncInterval);
    };
  }, [triggerAutoSync, refreshOfflineCount]);

  // Handle loading quotation from URL
  const loadedQuotationIdRef = useRef(null);

  useEffect(() => {
    const quotationId = searchParams?.get('quotationId') || searchParams?.get('orderId');

    // Only proceed if we have a quotation/order ID, reference data is loaded, and we haven't loaded this ID yet
    if (quotationId &&
      quotationId !== loadedQuotationIdRef.current &&
      customers.length > 0 &&
      stores.length > 0 &&
      currentView === 'create') {

      const loadQuotationFromUrl = async () => {
        try {
          setLoading(true);
          loadedQuotationIdRef.current = quotationId; // Mark as loading/loaded

          const response = await fetch(`/api/sales?id=${quotationId}`);
          if (!response.ok) throw new Error('Failed to fetch quotation/order details');
          const fullQuotation = await response.json();

          console.log('📦 Loaded Order/Quotation from URL:', fullQuotation);

          // Set Customer
          if (fullQuotation.customer) {
            const matchingCustomer = customers.find(c => c.cus_id === fullQuotation.customer.cus_id);
            setFormSelectedCustomer(matchingCustomer || fullQuotation.customer);
          } else if (fullQuotation.cus_id) {
            const customer = customers.find(c => c.cus_id === fullQuotation.cus_id);
            if (customer) setFormSelectedCustomer(customer);
          }

          // Set Store
          let selectedStore = null;
          if (fullQuotation.store_id) {
            selectedStore = stores.find(s => s.storeid === fullQuotation.store_id);
          }

          if (selectedStore) {
            setFormSelectedStore(selectedStore);
          } else if (stores.length > 0) {
            setFormSelectedStore(stores[0]);
            selectedStore = stores[0];
          }

          // Map Products if available
          if (fullQuotation.sale_details && Array.isArray(fullQuotation.sale_details) && fullQuotation.sale_details.length > 0) {
            const mappedProducts = fullQuotation.sale_details.map((item, index) => {
              const prod = findCatalogProduct(products, item.pro_id) || item.product;
              const parsed = parseSizeDetails(item.size, prod, formulas);
              const sNo = item.serial_no || item.vehicle_no || (item.size ? item.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) || (index + 1);
              const isTemp = Number(item.is_tempered) === 1 || item.is_tempered === true ? 1 : 0;
              const isGeneral =
                item.pro_id === 3 ||
                prod?.pro_title?.toLowerCase().includes('general product') ||
                /^(?:General:\s*|\[General:\s*)/i.test(String(item.size || '').trim());
              const genMatch = String(item.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
              let title = prod ? (prod.pro_title || prod.pro_name) : 'Unknown Product';
              if (isGeneral && genMatch) {
                title = genMatch[1].split(' - ')[0].trim() || title;
              }
              return {
                id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
                serial_no: sNo,
                pro_id: item.pro_id,
                pro_title: title,
                is_general: isGeneral,
                is_tempered: isTemp,
                product: prod,
                quantity: parseFloat(item.qnty || 0),
                rate: parseFloat(item.unit_rate || 0),
                amount: parseFloat(item.total_amount || 0),
                crate: prod ? (prod.pro_crate || '') : '',
                cost_price: getProductCostPrice(prod, isTemp),
                stock: 0,
                storeid: fullQuotation.store_id || selectedStore?.storeid,
                store_name: selectedStore ? selectedStore.store_name : 'Unknown',
                ...parsed,
                size: item.size || '',
                formula: getProductFormula(prod, products, formulas)
              };
            });
            setProductTableData(mappedProducts);
          }

          // Map Transport Options
          if (fullQuotation.transport_details && Array.isArray(fullQuotation.transport_details)) {
            const mappedTransport = fullQuotation.transport_details.map((item, index) => {
              const account = transportAccounts.find(t => t.cus_id === item.account_id);
              return {
                id: Date.now() + index + 100,
                name: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
                amount: parseFloat(item.amount || 0) || 0,
                accountId: item.account_id,
                accountName: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account')
              };
            });
            setTransportOptions(mappedTransport);
          } else {
            setTransportOptions([]);
          }

          // Map Fitter Options
          if (fullQuotation.fitter_details && Array.isArray(fullQuotation.fitter_details)) {
            const mappedFitter = fullQuotation.fitter_details.map((item, index) => {
              const account = fitterAccounts.find(f => f.cus_id === item.account_id) || item.account;
              return {
                id: Date.now() + index + 200,
                accountId: item.account_id,
                accountName: account ? account.cus_name : 'Fitter Account',
                amount: parseFloat(item.amount) || 0,
                description: `Fitting Charges - ${account?.cus_name || 'Fitter'}`
              };
            });
            setFitterOptions(mappedFitter);
          } else {
            setFitterOptions([]);
          }

          const isFromQuotation = String(fullQuotation.bill_type || '').toUpperCase() === 'QUOTATION';
          const alreadyPaid = isFromQuotation
            ? 0
            : parseFloat(fullQuotation.advance_payment || fullQuotation.payment || fullQuotation.cash_payment || 0);
          const charges = parseLoadedBillCharges(fullQuotation);
          const refLabel = isFromQuotation ? `Ref Quotation #${quotationId}` : `Ref Order #${quotationId}`;

          // Set payment & charges data (labour, fitter, discount, delivery, hardware)
          setPaymentData(prev => ({
            ...prev,
            advancePayment: alreadyPaid > 0 ? alreadyPaid : '',
            cash: '',
            bank: '',
            totalCashReceived: 0,
            discount: charges.discount > 0 ? charges.discount : '',
            labour: charges.labour > 0 ? charges.labour : '',
            deliveryCharges: charges.deliveryCharges > 0 ? charges.deliveryCharges : '',
            fittingCharges: charges.fittingCharges > 0 ? charges.fittingCharges : '',
            hardware: charges.hardware > 0 ? charges.hardware : '',
            cutterAmount: charges.cutterAmount > 0 ? charges.cutterAmount : '',
            dcNo: charges.dcNo || prev.dcNo || '',
            notes: charges.cleanedNotes ? `${charges.cleanedNotes} (${refLabel})` : refLabel,
            isLoadedOrder: !isFromQuotation
          }));

          if (!isFromQuotation) {
            setLoadedOrderId(parseInt(quotationId));
            showSnackbar(`Order #${quotationId} details loaded. Save bill to complete conversion.`, 'info');
          } else {
            setLoadedOrderId(null);
            showSnackbar(`Quotation #${quotationId} details and charges loaded.`, 'success');
          }
        } catch (error) {
          console.error('Error loading quotation from URL:', error);
          showSnackbar('Failed to load quotation from URL', 'error');
          loadedQuotationIdRef.current = null; // Reset on error so user can retry
        } finally {
          setLoading(false);
        }
      };

      loadQuotationFromUrl();
    }
  }, [searchParams, customers, stores, currentView]);

  // Handle loading draft from URL (draftId)
  const loadedDraftIdRef = useRef(null);

  useEffect(() => {
    const draftId = searchParams?.get('draftId');

    if (draftId &&
      draftId !== loadedDraftIdRef.current &&
      customers.length > 0 &&
      stores.length > 0 &&
      currentView === 'create') {

      const loadDraftFromUrl = async () => {
        try {
          setLoading(true);
          loadedDraftIdRef.current = draftId;

          const response = await fetch(`/api/draft-sales?id=${draftId}`);
          if (!response.ok) throw new Error('Failed to load draft');

          const fullDraft = await response.json();
          const formState = JSON.parse(fullDraft.form_state_json);

          if (formState.customer) setFormSelectedCustomer(formState.customer);
          if (formState.store) setFormSelectedStore(formState.store);
          if (formState.products) setProductTableData(formState.products);
          if (formState.paymentData) setPaymentData(normalizePaymentData(formState.paymentData));
          if (formState.billType) setBillType(formState.billType);
          if (formState.transportOptions) setTransportOptions(formState.transportOptions);

          setCurrentDraftId(parseInt(draftId));
          showSnackbar(`✅ Draft ${fullDraft.draft_code} loaded into POS`, 'success');
        } catch (error) {
          console.error('Error loading draft from URL:', error);
          showSnackbar('Failed to load draft from URL', 'error');
          loadedDraftIdRef.current = null;
        } finally {
          setLoading(false);
        }
      };

      loadDraftFromUrl();
    }
  }, [searchParams, customers, stores, currentView]);

  // Sale return state
  const [returnDialogOpen, setReturnDialogOpen] = useState(false);
  const [selectedSaleForReturn, setSelectedSaleForReturn] = useState(null);
  const [returnFormData, setReturnFormData] = useState({
    sale_id: '',
    cus_id: '',
    total_amount: '',
    discount: '',
    payment: '',
    payment_type: 'CASH',
    debit_account_id: '',
    credit_account_id: '',
    loader_id: '',
    shipping_amount: '',
    labour_charges: '',
    bill_type: 'BILL',
    reason: '',
    reference: '',
    return_details: []
  });
  const [debitAccountSearchTerm, setDebitAccountSearchTerm] = useState('');
  const [creditAccountSearchTerm, setCreditAccountSearchTerm] = useState('');

  // Form state for sales creation
  const [formSelectedCustomer, setFormSelectedCustomer] = useState(null);
  const [formSelectedProduct, setFormSelectedProduct] = useState(null);
  const [formSelectedStore, setFormSelectedStore] = useState(null);
  const customerHighlightRef = useRef(null);
  const productHighlightRef = useRef(null);
  const storeHighlightRef = useRef(null);

  // Sale Return state for main form
  const [saleSearchOpen, setSaleSearchOpen] = useState(false);
  const [saleSearchResults, setSaleSearchResults] = useState([]);
  const [saleInvoiceSearchLoading, setSaleInvoiceSearchLoading] = useState(false);
  const saleReturnInvoiceSearchRef = useRef(null);
  const saleReturnSearchTimerRef = useRef(null);
  const [selectedSaleForReturnMain, setSelectedSaleForReturnMain] = useState(null); // Distinct from dialog state

  // Addons state
  const [allAddons, setAllAddons] = useState([]);

  // Fetch active addons on mount
  useEffect(() => {
    fetch('/api/addons?status=ACTIVE')
      .then(res => res.ok ? res.json() : [])
      .then(data => {
        const arr = Array.isArray(data) ? data : (data?.data || []);
        setAllAddons(arr);
      })
      .catch(err => console.error('Failed to load addons:', err));
  }, []);

  // Product form state
  const [productFormData, setProductFormData] = useState({ ...EMPTY_PRODUCT_FORM_DATA });

  // Addons specifically associated with the currently selected product
  const availableAddonsForProduct = useMemo(() => {
    if (!formSelectedProduct) return [];
    const rawList = formSelectedProduct.addons || formSelectedProduct.associated_addons || formSelectedProduct.product_addons || [];
    const list = rawList
      .map(pa => {
        const base = pa.addon || pa;
        if (!base) return null;
        return {
          ...base,
          id: base.id || pa.addon_id,
          sale_price: (pa.sale_price !== null && pa.sale_price !== undefined) ? pa.sale_price : base.sale_price,
          is_linked: true
        };
      })
      .filter(Boolean);

    const map = new Map();
    list.forEach(a => {
      if (a.id && !map.has(a.id)) {
        map.set(a.id, a);
      }
    });
    return Array.from(map.values());
  }, [formSelectedProduct]);

  // Per-product dropdown 'eye' visibility state (which options show purchase rate)
  const [visibleCrates, setVisibleCrates] = useState([]);
  const toggleVisibleCrate = (proId) => {
    setVisibleCrates(prev => {
      const exists = prev.includes(proId);
      return exists ? prev.filter(id => id !== proId) : [...prev, proId];
    });
  };

  // Product table state
  const [productTableData, setProductTableData] = useState([]);
  const [isManualCalcSize, setIsManualCalcSize] = useState(false);
  const [activeRowId, setActiveRowId] = useState(null);
  const [cutters, setCutters] = useState([]);
  const [selectedCutterId, setSelectedCutterId] = useState('');
  const [selectedCutter, setSelectedCutter] = useState(null);
  const [cutterModalOpen, setCutterModalOpen] = useState(false);
  const [duplicateDialogOpen, setDuplicateDialogOpen] = useState(false);
  const [duplicateTargetRow, setDuplicateTargetRow] = useState(null);
  const [rowAddonModalOpen, setRowAddonModalOpen] = useState(false);
  const [rowAddonTarget, setRowAddonTarget] = useState(null);
  const [entryAddonModalOpen, setEntryAddonModalOpen] = useState(false);
  const [lossConfirmOpen, setLossConfirmOpen] = useState(false);
  const [lossItems, setLossItems] = useState([]);

  // Transport state
  const [transportOptions, setTransportOptions] = useState([]);
  const [transportAccounts, setTransportAccounts] = useState([]);
  const [newTransport, setNewTransport] = useState({
    amount: 0,
    accountId: ''
  });

  // Fitter state
  const [fitterOptions, setFitterOptions] = useState([]);
  const [fitterAccounts, setFitterAccounts] = useState([]);
  const [newFitter, setNewFitter] = useState({
    amount: '',
    accountId: ''
  });

  // Bank accounts state
  const [bankAccounts, setBankAccounts] = useState([]);

  // Payment and calculation state
  const [paymentData, setPaymentData] = useState({ ...EMPTY_PAYMENT_DATA });

  // Bill type state
  const [billType, setBillType] = useState(() => {
    if (typeof window === 'undefined') return 'BILL';
    const params = new URLSearchParams(window.location.search);
    return params.get('type') === 'return' ? 'SALE_RETURN' : 'BILL';
  });

  // Bill pricing rate selection: "Retail", "Whole sale", or "Direct Tempered"
  const [billPriceType, setBillPriceType] = useState('Retail');
  const [directTemperedCompany, setDirectTemperedCompany] = useState(null);
  const isDirectTemperedMode = billPriceType === 'Direct Tempered';

  // Supplier-first list for Direct Tempered Tempering Company / Supplier selection
  const directTemperedSupplierOptions = useMemo(() => {
    const list = Array.isArray(customers) ? customers : [];
    const isSup = (c) => {
      const cat = String(c?.customer_category?.cus_cat_title || '').toLowerCase();
      const type = String(c?.customer_type?.cus_type_title || '').toLowerCase();
      return cat.includes('supplier') || cat.includes('vendor') || cat.includes('creditor') || type.includes('supplier');
    };
    return [...list].sort((a, b) => {
      const aSup = isSup(a) ? 0 : 1;
      const bSup = isSup(b) ? 0 : 1;
      if (aSup !== bSup) return aSup - bSup;
      return String(a?.cus_name || '').localeCompare(String(b?.cus_name || ''));
    });
  }, [customers]);

  // Live Direct Tempered profit & company cost summary
  const directTemperedSummary = useMemo(() => {
    if (!isDirectTemperedMode) {
      return { customerQty: 0, companyQty: 0, savedQty: 0, customerTotal: 0, companyCost: 0, rateMarginProfit: 0, savedQtyProfit: 0, totalProfit: 0 };
    }
    let customerQty = 0;
    let companyQty = 0;
    let customerTotal = 0;
    let companyCost = 0;
    let rateMarginProfit = 0;
    let savedQtyProfit = 0;

    (productTableData || []).forEach((row) => {
      const cQty = parseFloat(row.quantity) || 0;
      const compQty = (row.company_qnty !== '' && row.company_qnty !== null && row.company_qnty !== undefined && !Number.isNaN(parseFloat(row.company_qnty)))
        ? parseFloat(row.company_qnty)
        : cQty;
      const saleRate = parseFloat(row.effective_rate ?? row.rate) || 0;
      const compRate = (row.company_rate !== '' && row.company_rate !== null && row.company_rate !== undefined && !Number.isNaN(parseFloat(row.company_rate)))
        ? parseFloat(row.company_rate)
        : getCartLineCostRate({ ...row, is_tempered: 1 }, products);
      const lineRev = parseFloat(row.amount) || Number((cQty * saleRate).toFixed(2));
      const lineCost = Number((compQty * compRate).toFixed(2));
      const saved = cQty - compQty;

      customerQty += cQty;
      companyQty += compQty;
      customerTotal += lineRev;
      companyCost += lineCost;
      rateMarginProfit += compQty * (saleRate - compRate);
      savedQtyProfit += saved * saleRate;
    });

    const discountVal = parseFloat(paymentData.discount) || 0;
    const savedQty = Number((customerQty - companyQty).toFixed(2));
    const totalProfit = Number((customerTotal - companyCost - discountVal).toFixed(2));

    return {
      customerQty: Number(customerQty.toFixed(2)),
      companyQty: Number(companyQty.toFixed(2)),
      savedQty,
      customerTotal: Number(customerTotal.toFixed(2)),
      companyCost: Number(companyCost.toFixed(2)),
      rateMarginProfit: Number(rateMarginProfit.toFixed(2)),
      savedQtyProfit: Number(savedQtyProfit.toFixed(2)),
      totalProfit,
    };
  }, [isDirectTemperedMode, productTableData, products, paymentData.discount]);

  // URL shortcuts: sale return or explicit ?view=create only (sidebar opens list)
  useEffect(() => {
    const viewParam = searchParams?.get('view');
    const typeParam = searchParams?.get('type');

    if (typeParam === 'return') {
      setBillType('SALE_RETURN');
      setCurrentView('create');
      return;
    }

    if (viewParam === 'create') {
      setBillType('BILL');
      setCurrentView('create');
      return;
    }

    // Sidebar / header "New Sale" → sales list
    setCurrentView('list');
  }, [searchParams]);

  // Flag to track when we're restoring screen state
  const [isRestoringScreen, setIsRestoringScreen] = useState(false);

  // Load Order state
  const [loadOrderDialogOpen, setLoadOrderDialogOpen] = useState(false);
  const [loadOrderList, setLoadOrderList] = useState([]);
  const [loadOrderListLoading, setLoadOrderListLoading] = useState(false);
  const [orderSearchTerm, setOrderSearchTerm] = useState('');
  const [isSearchingOrder, setIsSearchingOrder] = useState(false);
  const [loadedOrderId, setLoadedOrderId] = useState(null); // Track the order being converted to bill
  const [selectedCustomerTypeFilter, setSelectedCustomerTypeFilter] = useState(null); // Filter customers by type
  const [customerTypeFilterOpen, setCustomerTypeFilterOpen] = useState(false);
  const customerTypeHighlightRef = useRef(null);

  const salePageCustomerTypeOptions = useMemo(
    () => filterSalePageCustomerTypes(customerTypes),
    [customerTypes]
  );

  const isWalkinCustomer = (customer) => {
    if (!customer) return true;
    const name = (customer.cus_name || '').toLowerCase();
    const typeTitle = (customer.customer_type?.cus_type_title || customer.cus_type_title || '').toLowerCase();
    return (
      name.includes('walk') ||
      name.includes('cash') ||
      typeTitle.includes('walk') ||
      typeTitle.includes('cash')
    );
  };

  // Load Quotation state
  const [loadQuotationDialogOpen, setLoadQuotationDialogOpen] = useState(false);
  const [quotationSearchTerm, setQuotationSearchTerm] = useState('');

  // Customer creation popup state
  const [customerPopupOpen, setCustomerPopupOpen] = useState(false);
  const [editingCustomer, setEditingCustomer] = useState(false);
  const [customerCategories, setCustomerCategories] = useState([]);
  const [cities, setCities] = useState([]);

  // Popup states for adding new category, type, and city
  const [showCustomerCategoryPopup, setShowCustomerCategoryPopup] = useState(false);
  const [showCustomerTypePopup, setShowCustomerTypePopup] = useState(false);
  const [showCityPopup, setShowCityPopup] = useState(false);
  const [customerCategoryFormData, setCustomerCategoryFormData] = useState({ cus_cat_title: '' });
  const [customerTypeFormData, setCustomerTypeFormData] = useState({ cus_type_title: '' });
  const [cityFormData, setCityFormData] = useState({ city_name: '' });
  const [showAddProductPopup, setShowAddProductPopup] = useState(false);
  const [addProductFormData, setAddProductFormData] = useState({ pro_title: '', pro_description: '', cat_id: '', sub_cat_id: '', pro_crate: '', pro_sale_price: '', pro_baser_price: '', pro_cost_price: '', pro_stock_qnty: '', pro_unit: '', pro_packing: '', low_stock_quantity: '10' });
  const [isAddingProduct, setIsAddingProduct] = useState(false);
  const [productCatInput, setProductCatInput] = useState('');
  const [productSubCatInput, setProductSubCatInput] = useState('');
  const [isAddingCustomerCategory, setIsAddingCustomerCategory] = useState(false);
  const [isAddingCustomerType, setIsAddingCustomerType] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [isAddingCity, setIsAddingCity] = useState(false);
  const [showAddProductCategoryPopup, setShowAddProductCategoryPopup] = useState(false);
  const [addProductCategoryName, setAddProductCategoryName] = useState('');
  const [isAddingProductCategory, setIsAddingProductCategory] = useState(false);
  const [showAddProductSubCategoryPopup, setShowAddProductSubCategoryPopup] = useState(false);
  const [addProductSubCategoryFormData, setAddProductSubCategoryFormData] = useState({ sub_cat_name: '', cat_id: '' });
  const [isAddingProductSubCategory, setIsAddingProductSubCategory] = useState(false);

  const [newCustomer, setNewCustomer] = useState({ ...EMPTY_CUSTOMER_FORM });

  // Draft Sales state
  const [drafts, setDrafts] = useState([]);
  const [draftModalOpen, setDraftModalOpen] = useState(false);
  const [clearingAllDrafts, setClearingAllDrafts] = useState(false);
  const [currentDraftId, setCurrentDraftId] = useState(null);
  const [draftSearchTerm, setDraftSearchTerm] = useState('');
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);
  const [waSettings, setWaSettings] = useState({ is_enabled: false, auto_send_on_sale: true });

  // Fetch WhatsApp Automation settings
  useEffect(() => {
    fetch('/api/whatsapp/settings')
      .then((r) => r.json())
      .then((d) => {
        if (d?.settings) {
          setWaSettings(d.settings);
        }
      })
      .catch(() => { });
  }, []);

  // Additional filter states
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');

  // Snackbar state
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success'
  });

  // Helper functions
  const beginSaving = () => {
    setSavingBill(true);
  };

  const endSaving = () => {
    setSavingBill(false);
  };

  const showSnackbar = (message, severity = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  // Auto-select Main store when stores load
  useEffect(() => {
    if (Array.isArray(stores) && stores.length > 0) {
      const mainStore = stores.find(s => s.store_name?.toLowerCase().includes('main')) || stores[0];
      setFormSelectedStore(mainStore);
    }
  }, [stores]);

  // Auto-filter bank accounts when customers, categories, or types change
  useEffect(() => {
    if (customers.length > 0 && customerCategories.length > 0 && customerTypes.length > 0) {
      fetchBankAccounts(customers);
    }
  }, [customers, customerCategories, customerTypes]);

  // Ledger state
  const [ledgerDialogOpen, setLedgerDialogOpen] = useState(false);
  const [ledgerData, setLedgerData] = useState(null);
  const [ledgerPage, setLedgerPage] = useState(1);
  const [ledgerRowsPerPage, setLedgerRowsPerPage] = useState(100);
  const [ledgerSearchTerm, setLedgerSearchTerm] = useState('');

  const filteredLedgerEntries = useMemo(() => {
    const list = (ledgerData?.ledgerEntries || []).filter(entry => {
      if (!ledgerSearchTerm.trim()) return true;
      const s = ledgerSearchTerm.toLowerCase();
      return (
        entry.trnx_type?.toLowerCase().includes(s) ||
        String(entry.bill_no || '').toLowerCase().includes(s) ||
        entry.details?.toLowerCase().includes(s) ||
        (entry.payments?.[0]?.payment_details || '').toLowerCase().includes(s) ||
        String(entry.debit_amount || '').includes(s) ||
        String(entry.credit_amount || '').includes(s)
      );
    });
    // Latest entries first (newest date / higher ID first)
    return [...list].sort((a, b) => {
      const timeA = new Date(a.created_at || 0).getTime();
      const timeB = new Date(b.created_at || 0).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return (Number(b.l_id) || 0) - (Number(a.l_id) || 0);
    });
  }, [ledgerData, ledgerSearchTerm]);

  const displayedLedgerEntries = useMemo(() => {
    if (ledgerRowsPerPage === -1) return filteredLedgerEntries;
    const start = (ledgerPage - 1) * ledgerRowsPerPage;
    return filteredLedgerEntries.slice(start, start + ledgerRowsPerPage);
  }, [filteredLedgerEntries, ledgerPage, ledgerRowsPerPage]);

  const handleViewLedgerDocument = (entry) => {
    if (!entry || !entry.bill_no) return;
    const ref = String(entry.bill_no).trim();
    if (!ref) return;

    const isReturn = (entry.details || '').toLowerCase().includes('sale return') ||
      (entry.ledger_type || '').toLowerCase().includes('sale return') ||
      ref.startsWith('SR-');

    const cleanId = ref.replace(/^[A-Za-z]+-/, '');

    handleViewBill({
      sale_id: cleanId,
      bill_number: cleanId,
      is_return: isReturn,
      bill_type: isReturn ? 'SALE_RETURN' : 'BILL'
    });
  };
  const [ledgerLoading, setLedgerLoading] = useState(false);
  const [ledgerStartDate, setLedgerStartDate] = useState(() => {
    const d = new Date();
    d.setMonth(d.getMonth() - 1);
    return d.toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' });
  });
  const [ledgerEndDate, setLedgerEndDate] = useState(() => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Karachi' }));

  const fetchLedgerData = async (customerId) => {
    if (!customerId) return;
    try {
      setLedgerLoading(true);
      const response = await fetch(`/api/reports?type=customer-ledger&customerId=${customerId}&startDate=${ledgerStartDate}&endDate=${ledgerEndDate}`);
      if (response.ok) {
        const data = await response.json();
        setLedgerData(data);
      } else {
        showSnackbar('Error fetching ledger data', 'error');
      }
    } catch (error) {
      console.error('Error:', error);
      showSnackbar('Error fetching ledger data', 'error');
    } finally {
      setLedgerLoading(false);
    }
  };

  const handleOpenLedger = () => {
    if (formSelectedCustomer) {
      fetchLedgerData(formSelectedCustomer.cus_id);
      setLedgerDialogOpen(true);
    } else {
      showSnackbar('Please select a customer first', 'error');
    }
  };

  const handleOpenCustomerLedger = (sale, e) => {
    if (e) e.stopPropagation();
    const cusId = sale?.cus_id ?? sale?.customer?.cus_id;
    const cusName = sale?.customer?.cus_name;
    if (!cusId) {
      showSnackbar('Customer not found for this sale', 'error');
      return;
    }
    openAccountLedgerTab(cusId, cusName);
    router.push(FINANCE_LEDGER_PATH);
  };

  const handleSnackbarClose = () => {
    setSnackbar(prev => ({ ...prev, open: false }));
  };

  // Initialize first screen on component mount
  useEffect(() => {
    // Create initial state for screen 1
    const initialState = {
      formSelectedCustomer: null,
      formSelectedStore: null,
      productTableData: [],
      paymentData: {
        cash: '',
        bank: '',
        bankAccountId: '',
        totalCashReceived: 0,
        advancePayment: 0,
        discount: '',
        labour: '',
        deliveryCharges: '',
        notes: ''
      },
      billType: 'BILL',
      formSelectedProduct: null,
      productFormData: {
        quantity: '',
        rate: 0,
        amount: 0,
        stock: 0,
        crate: ''
      },
      newTransport: {
        amount: 0,
        accountId: ''
      },
      transportAccounts: [],
      transportOptions: [],
      timestamp: new Date().toLocaleTimeString(),
      customerName: 'New Sale'
    };

    // Set the initial screen stack with screen 1
    setScreenStack([initialState]);
    setCurrentScreenIndex(0);
    console.log('✅ Screen 1 initialized by default');
  }, []); // Run only once on component mount

  // ========== SCREEN STACK MANAGEMENT FUNCTIONS ==========
  // Capture current form state (deep copy to avoid reference issues)
  const captureScreenState = () => {
    const state = {
      // Customer and store selection
      formSelectedCustomer: formSelectedCustomer ? { ...formSelectedCustomer } : null,
      formSelectedStore: formSelectedStore ? { ...formSelectedStore } : null,

      // Product table (deep copy array)
      productTableData: JSON.parse(JSON.stringify(productTableData)),

      // Payment data (deep copy)
      paymentData: JSON.parse(JSON.stringify(paymentData)),

      // Bill type & Loaded Order ID
      billType: billType,
      loadedOrderId: loadedOrderId,

      // Product form
      formSelectedProduct: formSelectedProduct ? { ...formSelectedProduct } : null,
      productFormData: JSON.parse(JSON.stringify(productFormData)),

      // Transport
      newTransport: JSON.parse(JSON.stringify(newTransport)),
      transportAccounts: transportAccounts.map(t => ({ ...t })),
      transportOptions: transportOptions.map(t => ({ ...t })),

      // Metadata
      timestamp: new Date().toLocaleTimeString(),
      customerName: formSelectedCustomer?.cus_name || 'New Sale'
    };

    console.log('📸 Screen state captured:', state);
    return state;
  };

  // Auto-save current form state to the current screen in stack
  // (Inline auto-save in useEffects to avoid circular dependencies)

  // Restore form state (ensure all updates happen)
  const restoreScreenState = (state) => {
    if (!state) {
      console.warn('⚠️ No state to restore');
      return;
    }

    // Set flag to prevent automatic fetching during restoration
    setIsRestoringScreen(true);

    // Restore all state at once to ensure consistency
    setFormSelectedCustomer(state.formSelectedCustomer ?? null);
    setFormSelectedStore(state.formSelectedStore ?? null);
    setProductTableData(state.productTableData);
    setPaymentData(normalizePaymentData(state.paymentData));
    setBillType(state.billType || 'BILL');
    setLoadedOrderId(state.loadedOrderId || null);
    setFormSelectedProduct(state.formSelectedProduct ?? null);
    setProductFormData(normalizeProductFormData(state.productFormData));
    setNewTransport(state.newTransport);
    setTransportAccounts(state.transportAccounts || []);
    setTransportOptions(state.transportOptions || []);

    // Clear the flag after a short delay to allow state updates to complete
    setTimeout(() => {
      setIsRestoringScreen(false);
    }, 100);
  };

  // Clear form to new sale state
  const clearFormState = () => {
    console.log('🧹 Clearing form state');
    setEditingSale(null);
    setLoadedOrderId(null);
    setFormSelectedCustomer(null);
    setFormSelectedProduct(null);
    setFormSelectedStore(null);
    setProductTableData([]);
    setPaymentData({ ...EMPTY_PAYMENT_DATA });
    setBillType('BILL');
    setBillPriceType('Retail');
    setDirectTemperedCompany(null);
    setProductFormData({ ...EMPTY_PRODUCT_FORM_DATA });
    setNewTransport({ amount: 0, accountId: '' });
    // Note: transportAccounts are global and should not be cleared
    setTransportOptions([]);
    setNewFitter({ amount: '', accountId: '' });
    setFitterOptions([]);
    setShowScreenIndicator(true);
    setTimeout(() => setShowScreenIndicator(false), 1000);
    showSnackbar('📋 Form cleared - ready for new entry', 'info');
  };

  // Open new screen (Ctrl+Right)
  const openNewScreen = useCallback(() => {
    console.log('➡️ OPENING NEW SCREEN');
    console.log('📷 Current state before capture:', {
      customer: formSelectedCustomer?.cus_name,
      products: productTableData.length,
      totalAmount: paymentData
    });

    const currentState = captureScreenState();
    const newStack = screenStack.slice(0, currentScreenIndex + 1);

    // Ensure new screen has current transport accounts
    const newScreenState = {
      ...currentState,
      transportAccounts: transportAccounts.map(t => ({ ...t })),
      transportOptions: transportOptions.map(t => ({ ...t }))
    };

    newStack.push(newScreenState);

    console.log('📚 New stack created:', newStack.length, 'screens');

    setScreenStack(newStack);
    setCurrentScreenIndex(newStack.length - 1);

    // NOW clear form for the new blank screen (but keep transport accounts)
    clearFormState();
    showSnackbar(`📋 Screen ${newStack.length} | Starting fresh (previous state saved)`, 'info');
  }, [formSelectedCustomer, formSelectedStore, productTableData, paymentData, billType, formSelectedProduct, productFormData, newTransport, transportAccounts, transportOptions, currentScreenIndex, screenStack]);

  // Go back to previous screen (Ctrl+Left) - NO AUTO-CLEAR, only navigate if possible
  const goToPreviousScreen = useCallback(() => {
    console.log('⬅️ GOING TO PREVIOUS SCREEN');
    console.log('📊 Current stack:', {
      currentIndex: currentScreenIndex,
      stackLength: screenStack.length,
      stateAtCurrentIndex: screenStack[currentScreenIndex]
    });

    if (currentScreenIndex > 0) {
      const previousIndex = currentScreenIndex - 1;
      const previousState = screenStack[previousIndex];

      console.log('🔄 Restoring from index:', previousIndex);
      console.log('🔄 State to restore:', previousState);

      restoreScreenState(previousState);
      setCurrentScreenIndex(previousIndex);
      showSnackbar(`📋 Screen ${previousIndex + 1} | ${previousState.customerName}`, 'info');
    } else if (currentScreenIndex === 0) {
      // At first screen - can't go back, just notify user
      console.log('ℹ️ Already at first screen, cannot go back');
      showSnackbar('📋 You are at the first screen. Click "Cancel Current" to discard or "Cancel" to save later.', 'info');
    }
  }, [currentScreenIndex, screenStack]);

  // Go forward to next screen (Ctrl+Right after going back) - NO AUTO-CLEAR
  const goToNextScreen = useCallback(() => {
    console.log('➡️ GOING TO NEXT SCREEN');
    if (currentScreenIndex < screenStack.length - 1) {
      const nextIndex = currentScreenIndex + 1;
      const nextState = screenStack[nextIndex];
      restoreScreenState(nextState);
      setCurrentScreenIndex(nextIndex);
      showSnackbar(`📋 Screen ${nextIndex + 1} | ${nextState.customerName}`, 'info');
    } else {
      console.log('ℹ️ Already at last screen');
      showSnackbar('📋 You are at the last screen. Press Ctrl+Right to create a new screen.', 'info');
    }
  }, [currentScreenIndex, screenStack]);

  // Smart forward navigation - Go to next screen OR create new if at the end
  const handleForwardNavigation = useCallback(() => {
    console.log('➡️ SMART FORWARD NAVIGATION');
    console.log('📊 Current status:', {
      currentIndex: currentScreenIndex,
      stackLength: screenStack.length,
      isAtEnd: currentScreenIndex === screenStack.length - 1
    });

    if (currentScreenIndex < screenStack.length - 1) {
      // Not at end - go to next existing screen
      console.log('↪️ Going to next existing screen');
      goToNextScreen();
    } else {
      // At end - create new screen
      console.log('✨ Creating new screen');
      openNewScreen();
    }
  }, [currentScreenIndex, screenStack, goToNextScreen, openNewScreen]);

  // Cancel current screen - Remove it from the stack and go to previous or reset
  const cancelCurrentScreen = useCallback(() => {
    console.log('❌ CANCELING CURRENT SCREEN');
    console.log('📊 Stack before cancel:', {
      currentIndex: currentScreenIndex,
      stackLength: screenStack.length
    });

    if (screenStack.length === 1) {
      // Only default screen - reset the form
      clearFormState();
      showSnackbar('Screen 1 reset - ready for new entry', 'info');
    } else if (screenStack.length > 1 && currentScreenIndex > 0) {
      // Remove current screen and go back to previous
      const newStack = screenStack.filter((_, index) => index !== currentScreenIndex);
      setScreenStack(newStack);
      const previousIndex = currentScreenIndex - 1;
      const previousState = newStack[previousIndex];
      restoreScreenState(previousState);
      setCurrentScreenIndex(previousIndex);
      showSnackbar(`Screen ${previousIndex + 1} - previous restored`, 'info');
    } else if (screenStack.length > 1 && currentScreenIndex === 0) {
      // First of multiple screens - remove it and go to new first screen
      const newStack = screenStack.slice(1);
      setScreenStack(newStack);
      const newFirstState = newStack[0];
      restoreScreenState(newFirstState);
      setCurrentScreenIndex(0);
      showSnackbar('Screen canceled - next screen shown', 'info');
    }
  }, [currentScreenIndex, screenStack]);

  // Screen navigation keyboard shortcuts - FIX: Use memoized callbacks
  // Ctrl+Right: Go to next screen if exists, or create new
  // Ctrl+Left: Go to previous screen
  // Ctrl+X: Cancel current screen
  useEffect(() => {
    const handleScreenNavigation = (e) => {
      // Ctrl+Right Arrow = Go to next existing screen OR create new
      if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowRight') {
        e.preventDefault();
        console.log('⌨️ Ctrl+Right pressed');
        handleForwardNavigation();
      }
      // Ctrl+Left Arrow = Go to previous screen
      if ((e.ctrlKey || e.metaKey) && e.key === 'ArrowLeft') {
        e.preventDefault();
        console.log('⌨️ Ctrl+Left pressed');
        goToPreviousScreen();
      }
      // Ctrl+X = Cancel current screen
      if ((e.ctrlKey || e.metaKey) && (e.key === 'x' || e.key === 'X')) {
        e.preventDefault();
        console.log('⌨️ Ctrl+X pressed');
        cancelCurrentScreen();
      }
    };

    window.addEventListener('keydown', handleScreenNavigation);
    return () => window.removeEventListener('keydown', handleScreenNavigation);
  }, [handleForwardNavigation, goToPreviousScreen, cancelCurrentScreen]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle glass dimension change (Width x Height -> Calc W x Calc H -> Sq Ft)
  const handleDimensionChange = (field, value) => {
    setProductFormData(prev => {
      const updated = { ...prev, [field]: value };
      const wVal = field === 'width_in' ? value : updated.width_in;
      const hVal = field === 'height_in' ? value : updated.height_in;
      const pcsVal = field === 'pieces' ? value : updated.pieces;

      const dimResult = calculateGlassDimensions({
        width: wVal,
        height: hVal,
        pieces: pcsVal,
        formula: getProductFormula(formSelectedProduct, products, formulas)
      });

      const calcW = dimResult.calc_width || '';
      const calcH = dimResult.calc_height || '';
      const newQty = dimResult.quantity > 0 ? dimResult.quantity : (updated.quantity || 1);

      const addonsTotal = (updated.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const effectiveRate = (parseFloat(updated.rate) || 0) + addonsTotal;
      const amount = Number(((parseFloat(newQty) || 0) * effectiveRate).toFixed(0));

      return {
        ...updated,
        calc_width: calcW,
        calc_height: calcH,
        quantity: newQty,
        amount: amount,
      };
    });
  };

  // Toggle add-on for the current product entry
  const toggleProductAddon = (addon) => {
    setProductFormData(prev => {
      const addonId = addon.id || addon.addon_id;
      const exists = (prev.selected_addons || []).some(a => (a.id || a.addon_id) === addonId);
      const newSelected = exists
        ? (prev.selected_addons || []).filter(a => (a.id || a.addon_id) !== addonId)
        : [...(prev.selected_addons || []), addon];

      const addonsTotal = newSelected.reduce(
        (sum, a) => sum + (parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || 0)) || 0),
        0
      );
      const effectiveRate = (parseFloat(prev.rate) || 0) + addonsTotal;
      const quantity = parseFloat(prev.quantity) || 0;
      const amount = Number((quantity * effectiveRate).toFixed(0));

      return {
        ...prev,
        selected_addons: newSelected,
        amount: amount,
      };
    });
  };

  // Update price of an add-on in the top product entry form
  const updateProductFormAddonPrice = (addonId, newPrice) => {
    setProductFormData(prev => {
      const newSelected = (prev.selected_addons || []).map(a => {
        if ((a.id || a.addon_id) === addonId) {
          return { ...a, sale_price: newPrice, rate: newPrice };
        }
        return a;
      });

      const addonsTotal = newSelected.reduce(
        (sum, a) => sum + (parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || 0)) || 0),
        0
      );
      const effectiveRate = (parseFloat(prev.rate) || 0) + addonsTotal;
      const quantity = parseFloat(prev.quantity) || 0;
      const amount = Number((quantity * effectiveRate).toFixed(0));

      return {
        ...prev,
        selected_addons: newSelected,
        amount: amount,
      };
    });
  };

  // Handle Bill Price Type change ("Retail", "Whole sale", or "Direct Tempered")
  const handleBillPriceTypeChange = (newType) => {
    if (!newType || newType === billPriceType) return;
    setBillPriceType(newType);
    const isDT = newType === 'Direct Tempered';

    // 1. If product is currently loaded in entry fields, update its rate, tempered flag & company rate
    if (formSelectedProduct) {
      const wholesaleRate = parseFloat(formSelectedProduct.pro_wholesale_price);
      const retailRate = parseFloat(formSelectedProduct.pro_sale_price) || 0;
      const targetRate = (newType === 'Whole sale' && Number.isFinite(wholesaleRate) && wholesaleRate > 0)
        ? wholesaleRate
        : retailRate;
      const defaultTempCost = getProductCostPrice(formSelectedProduct, true);

      setProductFormData(prev => {
        const addonsTotal = (prev.selected_addons || []).reduce(
          (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
          0
        );
        const effectiveRate = targetRate + addonsTotal;
        const qty = parseFloat(prev.quantity) || 0;
        const amount = Number((qty * effectiveRate).toFixed(0));
        return {
          ...prev,
          rate: isDT && parseFloat(prev.rate) > 0 ? prev.rate : targetRate,
          is_tempered: isDT ? true : prev.is_tempered,
          company_rate: isDT ? (prev.company_rate || (defaultTempCost > 0 ? String(defaultTempCost) : '')) : prev.company_rate,
          cost_price: getProductCostPrice(formSelectedProduct, isDT ? true : prev.is_tempered),
          amount,
        };
      });
    } else if (isDT) {
      setProductFormData(prev => ({ ...prev, is_tempered: true }));
    }

    // 2. Update existing cart rows
    setProductTableData(prevItems => {
      if (!prevItems || prevItems.length === 0) return prevItems;
      return prevItems.map(item => {
        const matched = products.find(p => p.pro_id === item.pro_id);
        if (isDT) {
          const tempCost = matched ? getProductCostPrice(matched, true) : getProductCostPrice(item, true);
          return {
            ...item,
            is_tempered: 1,
            company_qnty: (item.company_qnty !== undefined && item.company_qnty !== null && item.company_qnty !== '')
              ? item.company_qnty
              : item.quantity,
            company_rate: (item.company_rate !== undefined && item.company_rate !== null && item.company_rate !== '')
              ? item.company_rate
              : (tempCost > 0 ? tempCost : ''),
            cost_price: tempCost || item.cost_price,
          };
        }
        if (!matched) return item;
        const wholesaleRate = parseFloat(matched.pro_wholesale_price);
        const retailRate = parseFloat(matched.pro_sale_price) || 0;
        const baseRate = (newType === 'Whole sale' && Number.isFinite(wholesaleRate) && wholesaleRate > 0)
          ? wholesaleRate
          : retailRate;
        const addonsTotal = (item.selected_addons || []).reduce(
          (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
          0
        );
        const effectiveRate = baseRate + addonsTotal;
        const qty = parseFloat(item.quantity) || 0;
        const amount = Number((qty * effectiveRate).toFixed(0));
        return {
          ...item,
          rate: baseRate,
          effective_rate: effectiveRate,
          amount,
        };
      });
    });

    showSnackbar(
      isDT
        ? 'Bill type set to "Direct Tempered" — No stock effect. Enter Company Size Returned & select Tempering Company.'
        : `Bill type changed to "${newType}". Product rates updated.`,
      'info'
    );
  };

  const [lastChargedRate, setLastChargedRate] = useState(null);
  const [lastChargedInfo, setLastChargedInfo] = useState(null);
  const [lastRateStatus, setLastRateStatus] = useState('idle'); // 'idle' | 'loading' | 'found' | 'not_found' 
  const [rowLastRates, setRowLastRates] = useState({}); 

  const formSelectedCustomerRef = useRef(formSelectedCustomer);
  useEffect(() => {
    formSelectedCustomerRef.current = formSelectedCustomer;
  }, [formSelectedCustomer]);

  const formSelectedProductRef = useRef(formSelectedProduct);
  useEffect(() => {
    formSelectedProductRef.current = formSelectedProduct;
  }, [formSelectedProduct]);

  // Handle rate change with functional state updater (safe for async and event calls)
  const handleRateChange = useCallback((newRate) => {
    const rate = parseFloat(newRate) || 0;
    setProductFormData(prev => {
      const quantity = parseFloat(prev.quantity) || 0;
      const addonsTotal = (prev.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const effectiveRate = rate + addonsTotal;
      const amount = Number((quantity * effectiveRate).toFixed(0));
      return {
        ...prev,
        rate: rate,
        amount: amount
      };
    });
  }, []);

  // Helper to get standard catalog price (retail or wholesale)
  const getProductCatalogRate = useCallback((product = formSelectedProduct) => {
    if (!product) return 0;
    const wholesaleRate = parseFloat(product.pro_wholesale_price);
    const retailRate = parseFloat(product.pro_sale_price) || 0;
    return (billPriceType === 'Whole sale' && Number.isFinite(wholesaleRate) && wholesaleRate > 0)
      ? wholesaleRate
      : retailRate;
  }, [billPriceType, formSelectedProduct]);

  // Fetch and apply last charged rate for a customer & product (triggered by Ctrl + L or click)
  const fetchAndApplyLastRate = async ({ cusId, proId, proTitle, onApply }) => {
    if (!cusId) {
      showSnackbar('Please select a customer first to check last charged rate', 'warning');
      return;
    }
    if (!proId) {
      showSnackbar('Please select a product first', 'warning');
      return;
    }
    setLastRateStatus('loading');
    try {
      const res = await fetch(`/api/sales/last-rate?cus_id=${cusId}&pro_id=${proId}`);
      if (!res.ok) {
        setLastChargedRate(null);
        setLastChargedInfo(null);
        setLastRateStatus('not_found');
        showSnackbar('Failed to fetch last charged rate', 'error');
        return;
      }
      const data = await res.json();
      if (data && data.last_rate != null) {
        const rateVal = parseFloat(data.last_rate);
        setLastChargedRate(rateVal);
        setLastChargedInfo(data);
        setLastRateStatus('found');
        if (onApply) onApply(rateVal);
        const billInfo = data.bill_type ? ` (${data.bill_type} #${data.bill_number || data.sale_id || ''})` : '';
        showSnackbar(`Last rate applied for ${proTitle || 'product'}: PKR ${rateVal}${billInfo}`, 'success');
      } else {
        setLastChargedRate(null);
        setLastChargedInfo(null);
        setLastRateStatus('not_found');
        showSnackbar(`No previous sale found for ${proTitle || 'this product'} with this customer`, 'info');
      }
    } catch (err) {
      console.error('Error fetching last rate:', err);
      setLastChargedRate(null);
      setLastChargedInfo(null);
      setLastRateStatus('not_found');
      showSnackbar('Error fetching last charged rate', 'error');
    }
  };

  // Auto-fetch last charged rate for display above textbox when product or customer changes
  useEffect(() => {
    const cusId = formSelectedCustomer?.cus_id;
    const proId = formSelectedProduct?.pro_id;
    if (!cusId || !proId) {
      setLastChargedRate(null);
      setLastChargedInfo(null);
      setLastRateStatus('idle');
      return;
    }
    let isMounted = true;
    setLastRateStatus('loading');
    fetch(`/api/sales/last-rate?cus_id=${cusId}&pro_id=${proId}`)
      .then(res => res.json())
      .then(data => {
        if (!isMounted) return;
        if (data && data.last_rate != null) {
          const rateVal = parseFloat(data.last_rate);
          setLastChargedRate(rateVal);
          setLastChargedInfo(data);
          setLastRateStatus('found');
          // Note: Keep original catalog rate in textbox. The last charged rate is displayed above the textbox.
          // User can click the "Last: {rate}" chip or press Ctrl+L to apply it.
        } else {
          setLastChargedRate(null);
          setLastChargedInfo(null);
          setLastRateStatus('not_found');
        }
      })
      .catch((err) => {
        console.error('Error fetching last rate:', err);
        if (isMounted) {
          setLastChargedRate(null);
          setLastChargedInfo(null);
          setLastRateStatus('not_found');
        }
      });
    return () => { isMounted = false; };
  }, [formSelectedCustomer?.cus_id, formSelectedProduct?.pro_id]);

  // Clear cached row rates when customer changes
  useEffect(() => {
    setRowLastRates({});
  }, [formSelectedCustomer?.cus_id]);

  // Auto-fetch last charged rate for items in cart that don't have it yet
  useEffect(() => {
    const cusId = formSelectedCustomer?.cus_id;
    if (!cusId || !productTableData.length) return;
    const missingProIds = [...new Set(productTableData.map(p => p.pro_id).filter(Boolean))]
      .filter(proId => rowLastRates[proId] === undefined);

    if (missingProIds.length === 0) return;

    let isMounted = true;
    missingProIds.forEach(proId => {
      fetch(`/api/sales/last-rate?cus_id=${cusId}&pro_id=${proId}`)
        .then(res => res.json())
        .then(data => {
          if (!isMounted) return;
          setRowLastRates(prev => ({
            ...prev,
            [proId]: data?.last_rate != null ? data : null
          }));
        })
        .catch(() => {
          if (!isMounted) return;
          setRowLastRates(prev => ({ ...prev, [proId]: null }));
        });
    });

    return () => { isMounted = false; };
  }, [formSelectedCustomer?.cus_id, productTableData, rowLastRates]);

  // Handle product selection
  const handleProductSelect = (selectedProduct) => {
    console.log('🔍 Product selected:', selectedProduct);
    setFormSelectedProduct(selectedProduct);

    if (selectedProduct) {
      const wholesaleRate = parseFloat(selectedProduct.pro_wholesale_price);
      const retailRate = parseFloat(selectedProduct.pro_sale_price) || 0;
      const defaultRate = (billPriceType === 'Whole sale' && Number.isFinite(wholesaleRate) && wholesaleRate > 0)
        ? wholesaleRate
        : retailRate;
      setProductFormData(prev => {
        const dimResult = calculateGlassDimensions({
          width: prev.width_in,
          height: prev.height_in,
          pieces: prev.pieces,
          formula: getProductFormula(selectedProduct, products, formulas)
        });
        const calcW = dimResult.calc_width || '';
        const calcH = dimResult.calc_height || '';
        const qty = dimResult.quantity > 0 ? dimResult.quantity : (prev.quantity || 1);

        const addonsTotal = (prev.selected_addons || []).reduce(
          (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
          0
        );
        const effectiveRate = defaultRate + addonsTotal;
        const amount = Number(((parseFloat(qty) || 0) * effectiveRate).toFixed(0));

        const isDT = billPriceType === 'Direct Tempered';
        const nextIsTemp = isDT ? true : prev.is_tempered;
        const nextCostPrice = getProductCostPrice(selectedProduct, nextIsTemp);

        return {
          ...prev,
          calc_width: calcW,
          calc_height: calcH,
          quantity: qty,
          rate: defaultRate,
          stock: 0,
          amount: amount,
          crate: selectedProduct.pro_crate || '',
          is_tempered: nextIsTemp,
          company_qnty: isDT ? '' : prev.company_qnty,
          company_rate: isDT ? (nextCostPrice > 0 ? String(nextCostPrice) : '') : prev.company_rate,
          cost_price: nextCostPrice,
        };
      });

      // Ensure store is set to Main Store
      const storeToUse = formSelectedStore || (stores.find(s => s.store_name?.toLowerCase().includes('main')) || stores[0]);
      if (storeToUse?.storeid) {
        if (!formSelectedStore) setFormSelectedStore(storeToUse);
        fetchStoreStock(storeToUse.storeid, selectedProduct.pro_id);
      }
    } else {
      setProductFormData({ ...EMPTY_PRODUCT_FORM_DATA, cost_price: 0 });
    }
  };

  // Fetch store-wise stock for a product
  const fetchStoreStock = async (storeId, productId) => {
    try {
      const res = await fetch(`/api/store-stock?store_id=${storeId}&pro_id=${productId}`);
      if (!res.ok) throw new Error('Failed to fetch store stock');
      const data = await res.json();
      console.log('📦 Store stock raw response:', data);

      let payload = data;
      if (payload && typeof payload === 'object') {
        payload = payload.data ?? payload.value ?? payload.stock ?? payload;
      }

      let stockQty = 0;
      if (typeof payload === 'number') {
        stockQty = payload;
      } else if (Array.isArray(payload)) {
        const first = payload[0] ?? {};
        stockQty = parseInt(first.stock_quantity ?? first.quantity ?? first.stock ?? 0);
      } else if (payload && typeof payload === 'object') {
        stockQty = parseInt(payload.stock_quantity ?? payload.quantity ?? payload.stock ?? 0);
      }

      const reservedQty = productTableData
        .filter(r => r.pro_id === productId && r.storeid === storeId)
        .reduce((sum, r) => sum + (parseFloat(r.qnty ?? r.quantity ?? 0) || 0), 0);

      const available = (isNaN(stockQty) ? 0 : stockQty) - reservedQty;
      setProductFormData(prev => ({ ...prev, stock: available }));
    } catch (e) {
      console.error('Failed to load store stock', e);
      setProductFormData(prev => ({ ...prev, stock: 0 }));
    }
  };

  // When store or product changes, refresh store-wise stock
  useEffect(() => {
    if (formSelectedStore?.storeid && formSelectedProduct?.pro_id) {
      fetchStoreStock(formSelectedStore.storeid, formSelectedProduct.pro_id);
    }
  }, [formSelectedStore, formSelectedProduct]);

  // Get live split amounts for current entry row (Glass Total, Ad-ons Total, Net Total)
  const getLiveRowTotals = () => {
    const liveQty = parseFloat(productFormData.quantity) || 0;
    const liveGlassRate = parseFloat(productFormData.rate) || 0;
    const liveAddonsRate = (productFormData.selected_addons || []).reduce(
      (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
      0
    );
    const liveGlassTotal = Number((liveQty * liveGlassRate).toFixed(0));
    const liveAddonsTotal = Number((liveQty * liveAddonsRate).toFixed(0));
    const liveNetTotal = Number((liveQty * (liveGlassRate + liveAddonsRate)).toFixed(0));
    return { liveQty, liveGlassRate, liveAddonsRate, liveGlassTotal, liveAddonsTotal, liveNetTotal };
  };

  const handleQuantityChange = (newQuantity) => {
    const quantity = parseFloat(newQuantity) || 0;
    const addonsTotal = (productFormData.selected_addons || []).reduce(
      (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
      0
    );
    const effectiveRate = (parseFloat(productFormData.rate) || 0) + addonsTotal;
    const amount = Number((quantity * effectiveRate).toFixed(0));

    setProductFormData(prev => ({
      ...prev,
      quantity: quantity,
      amount: amount
    }));
  };



  // Cutter management helpers
  const fetchCutters = useCallback(async () => {
    try {
      const res = await fetch('/api/cutters?status=ACTIVE');
      if (res.ok) {
        const data = await res.json();
        setCutters(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error('Error fetching cutters:', err);
    }
  }, []);

  useEffect(() => {
    fetchCutters();
  }, [fetchCutters]);

  // Handle row-level updates in the product table
  const updateRowSerial = (rowId, newSerial) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      return { ...p, serial_no: newSerial };
    }));
  };

  const getRowAddonsSummary = (p) => {
    const addonItems = (p.selected_addons || []).map(a => {
      const name = a.name || a.addon?.name;
      const rate = parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || a.rate || 0)) || 0;
      return rate > 0 ? `${name} @ ${rate}` : name;
    }).filter(Boolean);
    if (addonItems.length > 0) return ` [Ad-Ons: ${addonItems.join(', ')}]`;
    const existing = p.size?.match(/[\[\(](?:Ad-?Ons?|Addons?):\s*([^\]\)]+)[\]\)]/i);
    return existing ? ` [Ad-Ons: ${existing[1]}]` : '';
  };

  const updateRowEnteredDimension = (rowId, field, newVal) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const updated = { ...p, [field]: newVal };
      const wVal = updated.width_in;
      const hVal = updated.height_in;
      const pcs = parseInt(updated.pieces, 10) || 1;

      // Find product formula if available
      const prodFormula = getProductFormula(p, products, formulas);

      const dimResult = calculateGlassDimensions({
        width: wVal,
        height: hVal,
        pieces: pcs,
        formula: prodFormula
      });

      const cW = dimResult.calc_width !== '' ? dimResult.calc_width : (parseFloat(updated.calc_width) || 0);
      const cH = dimResult.calc_height !== '' ? dimResult.calc_height : (parseFloat(updated.calc_height) || 0);

      let qty = parseFloat(p.quantity) || 0;
      if (cW > 0 && cH > 0) {
        qty = Number(((cW * cH / 144) * pcs).toFixed(2));
      } else if (dimResult.quantity > 0) {
        qty = dimResult.quantity;
      }

      const glassRate = parseFloat(p.rate || p.glass_rate || 0);
      const addonsTotal = (p.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const effectiveRate = glassRate + addonsTotal;
      const glassAmount = Number((qty * glassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const lineAmount = Number((qty * effectiveRate).toFixed(0));

      const addonsSummary = getRowAddonsSummary(p);
      let sizeStr = '';
      if (updated.width_in && updated.height_in) {
        sizeStr = `${updated.width_in}"×${updated.height_in}" (Avail: ${cW}"×${cH}") [${pcs} pcs]${addonsSummary}`;
      } else if (cW > 0 && cH > 0) {
        sizeStr = `(Avail: ${cW}"×${cH}") [${pcs} pcs]${addonsSummary}`;
      } else if (addonsSummary) {
        sizeStr = addonsSummary.trim();
      }
      if (p.comments) {
        sizeStr = sizeStr ? `${sizeStr} - ${p.comments}` : p.comments;
      }

      return {
        ...updated,
        calc_width: cW,
        calc_height: cH,
        quantity: qty,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: lineAmount,
        size: sizeStr,
      };
    }));
  };

  const updateRowCalcDimension = (rowId, field, newVal) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const updated = { ...p, [field]: newVal };
      const cW = parseFloat(updated.calc_width) || 0;
      const cH = parseFloat(updated.calc_height) || 0;
      const pcs = parseInt(updated.pieces, 10) || 1;

      let qty = parseFloat(p.quantity) || 0;
      if (cW > 0 && cH > 0) {
        qty = Number(((cW * cH / 144) * pcs).toFixed(2));
      }

      const glassRate = parseFloat(p.rate || p.glass_rate || 0);
      const addonsTotal = (p.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const effectiveRate = glassRate + addonsTotal;
      const glassAmount = Number((qty * glassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const lineAmount = Number((qty * effectiveRate).toFixed(0));

      const addonsSummary = getRowAddonsSummary(p);
      let sizeStr = '';
      if (p.width_in && p.height_in) {
        sizeStr = `${p.width_in}"×${p.height_in}" (Avail: ${updated.calc_width}"×${updated.calc_height}") [${pcs} pcs]${addonsSummary}`;
      } else if (cW > 0 && cH > 0) {
        sizeStr = `(Avail: ${updated.calc_width}"×${updated.calc_height}") [${pcs} pcs]${addonsSummary}`;
      } else if (addonsSummary) {
        sizeStr = addonsSummary.trim();
      }
      if (p.comments) {
        sizeStr = sizeStr ? `${sizeStr} - ${p.comments}` : p.comments;
      }

      return {
        ...updated,
        quantity: qty,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: lineAmount,
        size: sizeStr,
      };
    }));
  };

  const updateRowPieces = (rowId, newPieces) => {
    const pcs = parseInt(newPieces, 10) || 1;
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const cW = parseFloat(p.calc_width) || 0;
      const cH = parseFloat(p.calc_height) || 0;

      let qty = parseFloat(p.quantity) || 0;
      if (cW > 0 && cH > 0) {
        qty = Number(((cW * cH / 144) * pcs).toFixed(2));
      } else {
        qty = pcs;
      }

      const glassRate = parseFloat(p.rate || p.glass_rate || 0);
      const addonsTotal = (p.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const effectiveRate = glassRate + addonsTotal;
      const glassAmount = Number((qty * glassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const lineAmount = Number((qty * effectiveRate).toFixed(0));

      const addonsSummary = getRowAddonsSummary(p);
      let sizeStr = '';
      if (p.width_in && p.height_in) {
        sizeStr = `${p.width_in}"×${p.height_in}" (Avail: ${p.calc_width}"×${p.calc_height}") [${pcs} pcs]${addonsSummary}`;
      } else if (cW > 0 && cH > 0) {
        sizeStr = `(Avail: ${p.calc_width}"×${p.calc_height}") [${pcs} pcs]${addonsSummary}`;
      } else if (addonsSummary) {
        sizeStr = addonsSummary.trim();
      }
      if (p.comments) {
        sizeStr = sizeStr ? `${sizeStr} - ${p.comments}` : p.comments;
      }

      return {
        ...p,
        pieces: pcs,
        quantity: qty,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: lineAmount,
        size: sizeStr,
      };
    }));
  };

  const applyRowAddons = (rowId, selectedAddonList) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const addonsTotal = (selectedAddonList || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const qty = parseFloat(p.quantity) || 0;
      const glassRate = parseFloat(p.rate || p.glass_rate || 0);
      const effectiveRate = glassRate + addonsTotal;
      const glassAmount = Number((qty * glassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const lineAmount = Number((qty * effectiveRate).toFixed(0));

      const addonItems = (selectedAddonList || []).map(a => {
        const name = a.name || a.addon?.name;
        const rate = parseFloat(a.sale_price || a.addon?.sale_price || a.rate || 0);
        return rate > 0 ? `${name} @ ${rate}` : name;
      }).filter(Boolean);
      let updatedSize = p.size || '';
      updatedSize = updatedSize.replace(/\s*\[(?:Ad-?Ons?|Addons?):\s*[^\]]+\]/i, '').trim();
      if (addonItems.length > 0) {
        if (updatedSize.includes(' - ')) {
          const parts = updatedSize.split(' - ');
          updatedSize = `${parts[0]} [Ad-Ons: ${addonItems.join(', ')}] - ${parts.slice(1).join(' - ')}`;
        } else {
          updatedSize = `${updatedSize} [Ad-Ons: ${addonItems.join(', ')}]`.trim();
        }
      }

      return {
        ...p,
        size: updatedSize,
        selected_addons: selectedAddonList,
        addons_rate: addonsTotal,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: lineAmount,
      };
    }));
    showSnackbar('Ad-ons updated for item', 'success');
  };

  const handleExecuteDuplicate = (targetRow, count = 1) => {
    const numCopies = Math.max(1, parseInt(count, 10) || 1);
    setProductTableData(prev => {
      const targetIdx = prev.findIndex(p => p.id === targetRow.id);
      if (targetIdx === -1) return prev;
      const target = prev[targetIdx];
      const clones = [];
      for (let i = 0; i < numCopies; i++) {
        clones.push({
          ...target,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
          serial_no: target.serial_no ? `${target.serial_no}` : undefined,
          selected_addons: Array.isArray(target.selected_addons) ? [...target.selected_addons] : [],
        });
      }
      const next = [...prev];
      next.splice(targetIdx + 1, 0, ...clones);
      return next;
    });
    showSnackbar(`Duplicated ${numCopies} row(s) successfully`, 'success');
  };

  // Keyboard shortcut Ctrl + + for duplicate row
  useEffect(() => {
    const handleDuplicateKeyDown = (e) => {
      if (e.ctrlKey && (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' || e.code === 'Equal')) {
        e.preventDefault();
        if (productTableData.length > 0) {
          const target = activeRowId
            ? productTableData.find(p => p.id === activeRowId) || productTableData[0]
            : productTableData[0];
          setDuplicateTargetRow(target);
          setDuplicateDialogOpen(true);
        }
      }
    };
    window.addEventListener('keydown', handleDuplicateKeyDown);
    return () => window.removeEventListener('keydown', handleDuplicateKeyDown);
  }, [productTableData, activeRowId]);

  // Handle row-level updates in the product table
  const updateRowComments = (rowId, newComment) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const addonsSummary = getRowAddonsSummary(p);
      let sizeStr = '';
      if (p.width_in && p.height_in) {
        sizeStr = `${p.width_in}"×${p.height_in}" (Avail: ${p.calc_width}"×${p.calc_height}") [${p.pieces || 1} pcs]${addonsSummary}`;
      } else if (addonsSummary) {
        sizeStr = addonsSummary.trim();
      }
      if (newComment) {
        sizeStr = sizeStr ? `${sizeStr} - ${newComment}` : newComment;
      }
      return {
        ...p,
        comments: newComment,
        size: sizeStr,
      };
    }));
  };

  const updateRowQuantity = (rowId, newQty) => {
    const qty = parseFloat(newQty) || 0;
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const glassRate = parseFloat(p.rate) || 0;
      const addonsTotal = (p.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const glassAmount = Number((qty * glassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const effectiveRate = glassRate + addonsTotal;
      return {
        ...p,
        quantity: qty,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: Number((qty * effectiveRate).toFixed(0)),
      };
    }));
  };

  const updateRowCompanyField = (rowId, field, value) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      return {
        ...p,
        [field]: value,
      };
    }));
  };

  const updateRowRate = (rowId, newRate) => {
    const rate = parseFloat(newRate) || 0;
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const addonsTotal = (p.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const qty = parseFloat(p.quantity) || 0;
      const glassAmount = Number((qty * rate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const effectiveRate = rate + addonsTotal;
      return {
        ...p,
        rate: rate,
        glass_rate: rate,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: Number((qty * effectiveRate).toFixed(0)),
      };
    }));
  };

  const updateRowTitle = (rowId, newTitle) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const addonsSummary = (p.selected_addons || []).length > 0
        ? ` [Ad-Ons: ${(p.selected_addons || []).map(a => {
            const name = a.name || a.addon?.name;
            const rate = parseFloat(a.sale_price || a.addon?.sale_price || a.rate || 0);
            return rate > 0 ? `${name} @ ${rate}` : name;
          }).filter(Boolean).join(', ')}]`
        : '';
      const commentPart = p.comments ? ` - ${p.comments}` : '';
      return {
        ...p,
        pro_title: newTitle,
        is_general: true,
        size: `General: ${newTitle}${addonsSummary}${commentPart}`
      };
    }));
  };

  const handleAddGeneralItem = () => {
    const store = formSelectedStore || stores.find(s => s.store_name?.toLowerCase().includes('main')) || stores[0];
    const generalProd = products.find(p => p.pro_title?.toLowerCase().includes('general product')) || { pro_id: 3, pro_title: 'General Product' };
    const existingGenCount = productTableData.filter(p => p.is_general || p.pro_id === 3 || p.pro_title?.toLowerCase().includes('general product')).length;
    const defaultName = existingGenCount > 0 ? `General Item ${existingGenCount + 1}` : 'General Item';
    const newProduct = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      pro_id: generalProd.pro_id,
      pro_title: defaultName,
      is_general: true,
      is_tempered: 0,
      storeid: store?.storeid || 1,
      store_name: store?.store_name || 'Main Store',
      width_in: '',
      height_in: '',
      calc_width: '',
      calc_height: '',
      pieces: 1,
      quantity: 1,
      rate: 0,
      glass_rate: 0,
      addons_rate: 0,
      glass_amount: 0,
      addons_amount: 0,
      effective_rate: 0,
      selected_addons: [],
      comments: '',
      amount: 0,
      stock: 9999,
      size: `General: ${defaultName}`,
      cost_price: 0
    };
    setProductTableData(prev => [...prev, newProduct]);
    setActiveRowId(newProduct.id);
    showSnackbar('General item row added. Enter name and rate directly in the grid.', 'success');
  };

  const removeRowAddon = (rowId, addonId) => {
    setProductTableData(prev => prev.map(p => {
      if (p.id !== rowId) return p;
      const newSelected = (p.selected_addons || []).filter(a => (a.id || a.addon_id) !== addonId);
      const addonsTotal = newSelected.reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const qty = parseFloat(p.quantity) || 0;
      const glassRate = parseFloat(p.rate) || 0;
      const glassAmount = Number((qty * glassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const effectiveRate = glassRate + addonsTotal;

      const addonItems = newSelected.map(a => {
        const name = a.name || a.addon?.name;
        const rate = parseFloat(a.sale_price || a.addon?.sale_price || a.rate || 0);
        return rate > 0 ? `${name} @ ${rate}` : name;
      }).filter(Boolean);
      let updatedSize = p.size || '';
      updatedSize = updatedSize.replace(/\s*\[(?:Ad-?Ons?|Addons?):\s*[^\]]+\]/i, '').trim();
      if (addonItems.length > 0) {
        if (updatedSize.includes(' - ')) {
          const parts = updatedSize.split(' - ');
          updatedSize = `${parts[0]} [Ad-Ons: ${addonItems.join(', ')}] - ${parts.slice(1).join(' - ')}`;
        } else {
          updatedSize = `${updatedSize} [Ad-Ons: ${addonItems.join(', ')}]`.trim();
        }
      }

      return {
        ...p,
        size: updatedSize,
        selected_addons: newSelected,
        addons_rate: addonsTotal,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: Number((qty * effectiveRate).toFixed(0)),
      };
    }));
  };

  // Handle adding product to table
  const handleAddProductToTable = () => {
    if (!formSelectedProduct) {
      showSnackbar('Please select a product', 'error');
      return;
    }
    const store = formSelectedStore || stores.find(s => s.store_name?.toLowerCase().includes('main')) || stores[0];
    if (!store) {
      showSnackbar('Please select a store', 'error');
      return;
    }
    if ((parseFloat(productFormData.quantity) || 0) <= 0) {
      showSnackbar('Please enter a valid quantity / dimensions', 'error');
      return;
    }
    if ((parseFloat(productFormData.rate) || 0) <= 0) {
      showSnackbar('Please enter a valid rate', 'error');
      return;
    }

    const addonsTotal = (productFormData.selected_addons || []).reduce(
      (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
      0
    );
    const glassRate = parseFloat(productFormData.rate) || 0;
    const effectiveRate = glassRate + addonsTotal;
    const qty = parseFloat(productFormData.quantity) || 0;
    const glassAmount = Number((qty * glassRate).toFixed(0));
    const addonsAmount = Number((qty * addonsTotal).toFixed(0));
    const lineAmount = Number((qty * effectiveRate).toFixed(0));

    const w = productFormData.width_in;
    const h = productFormData.height_in;
    const cW = productFormData.calc_width || (w ? Math.ceil(parseFloat(w)) : '');
    const cH = productFormData.calc_height || (h ? Math.ceil(parseFloat(h)) : '');
    const pcs = parseInt(productFormData.pieces, 10) || 1;

    let sizeStr = '';
    const isGeneral = formSelectedProduct.is_general || formSelectedProduct.pro_title?.toLowerCase().includes('general product') || formSelectedProduct.pro_id === 3;
    const itemTitle = isGeneral && productFormData.comments ? productFormData.comments : formSelectedProduct.pro_title;

    const addonItems = (productFormData.selected_addons || []).map(a => {
      const name = a.name || a.addon?.name;
      const rate = parseFloat(a.sale_price || a.addon?.sale_price || a.rate || 0);
      return rate > 0 ? `${name} @ ${rate}` : name;
    }).filter(Boolean);
    const addonsSummary = addonItems.length > 0 ? ` [Ad-Ons: ${addonItems.join(', ')}]` : '';

    if (w && h) {
      sizeStr = `${w}"×${h}" (Avail: ${cW}"×${cH}") [${pcs} pcs]${addonsSummary}`;
    } else if (addonsSummary) {
      sizeStr = addonsSummary.trim();
    }
    if (productFormData.comments) {
      sizeStr = sizeStr ? `${sizeStr} - ${productFormData.comments}` : productFormData.comments;
    }
    if (isGeneral && !sizeStr) {
      sizeStr = `General: ${itemTitle}${addonsSummary}`;
    } else if (isGeneral && addonsSummary && !sizeStr.includes('Ad-Ons:')) {
      sizeStr += addonsSummary;
    }

    const isDT = billPriceType === 'Direct Tempered';
    const effectiveTempered = isDT ? 1 : (productFormData.is_tempered ? 1 : 0);
    const defaultCompCost = getProductCostPrice(formSelectedProduct, effectiveTempered);
    const resolvedCompQty = isDT
      ? (productFormData.company_qnty !== '' && productFormData.company_qnty !== null && productFormData.company_qnty !== undefined && !Number.isNaN(parseFloat(productFormData.company_qnty))
        ? parseFloat(productFormData.company_qnty)
        : qty)
      : null;
    const resolvedCompRate = isDT
      ? (productFormData.company_rate !== '' && productFormData.company_rate !== null && productFormData.company_rate !== undefined && !Number.isNaN(parseFloat(productFormData.company_rate))
        ? parseFloat(productFormData.company_rate)
        : defaultCompCost)
      : null;

    const newProduct = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      pro_id: formSelectedProduct.pro_id,
      pro_title: itemTitle,
      is_general: isGeneral,
      is_tempered: effectiveTempered,
      company_qnty: resolvedCompQty,
      company_rate: resolvedCompRate,
      storeid: store.storeid,
      store_name: store.store_name,
      width_in: w || '',
      height_in: h || '',
      calc_width: cW || '',
      calc_height: cH || '',
      pieces: pcs,
      quantity: qty,
      rate: glassRate,
      glass_rate: glassRate,
      addons_rate: addonsTotal,
      glass_amount: glassAmount,
      addons_amount: addonsAmount,
      effective_rate: effectiveRate,
      selected_addons: [...(productFormData.selected_addons || [])],
      comments: productFormData.comments || '',
      amount: lineAmount,
      stock: productFormData.stock,
      size: sizeStr,
      cost_price: defaultCompCost,
      formula: getProductFormula(formSelectedProduct, products, formulas),
      last_rate: lastChargedRate != null ? lastChargedRate : null,
      last_rate_info: lastChargedInfo || null
    };

    if (lastChargedRate != null && formSelectedProduct?.pro_id) {
      setRowLastRates(prev => ({
        ...prev,
        [formSelectedProduct.pro_id]: lastChargedInfo || { last_rate: lastChargedRate }
      }));
    }

    setProductTableData(prev => [...prev, newProduct]);
    showSnackbar('Product added to cart', 'success');

    // Reset form
    setFormSelectedProduct(null);
    setProductFormData({ ...EMPTY_PRODUCT_FORM_DATA });

    setTimeout(() => {
      const productInput = document.querySelector('input[placeholder*="Select product"]');
      if (productInput) {
        productInput.focus();
      }
    }, 100);
  };

  // Keyboard shortcut 'a' to add product
  useEffect(() => {
    const handleGlobalKeyDown = (e) => {
      const activeEl = document.activeElement;
      const isTextInput = (activeEl?.tagName === 'INPUT' &&
        !['number', 'radio', 'checkbox', 'submit', 'button'].includes(activeEl?.type)) ||
        activeEl?.tagName === 'TEXTAREA' ||
        activeEl?.isContentEditable;

      // Keyboard shortcut Ctrl+L / Cmd+L: fetch & apply last charged rate globally
      if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L' || e.code === 'KeyL')) {
        e.preventDefault();
        fetchAndApplyLastRate({
          cusId: formSelectedCustomerRef.current?.cus_id,
          proId: formSelectedProductRef.current?.pro_id,
          proTitle: formSelectedProductRef.current?.pro_title,
          onApply: (rate) => handleRateChange(rate)
        });
      }

      // Trigger if 'a' is pressed and not in a text input/textarea
      if (e.key.toLowerCase() === 'a' && !isTextInput) {
        const addBtn = document.getElementById('add-product-btn');
        if (addBtn && !addBtn.disabled) {
          e.preventDefault();
          addBtn.click();
        }
      }
    };

    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Handle removing product from table
  const handleRemoveProductFromTable = (productId) => {
    setProductTableData(prev => prev.filter(item => item.id !== productId));
    showSnackbar('Product removed from table', 'success');
  };

  const moveProductRow = (index, direction) => {
    setProductTableData(prev => {
      const next = [...prev];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  };

  // Preserve the exact arrangement of items as configured in the table by the user
  const getCartItemsInAddOrder = (cart = productTableData) => [...cart];

  const getSaleDetailsInAddOrder = (details) => {
    if (!Array.isArray(details) || !details.length) return [];
    if (details.some((d) => d.sale_detail_id != null)) {
      return [...details].sort(
        (a, b) => Number(a.sale_detail_id || 0) - Number(b.sale_detail_id || 0)
      );
    }
    return [...details];
  };

  const getSaleDetailsForCart = (details) => [...getSaleDetailsInAddOrder(details)];

  // Smart rate and quantity formatter: hide .00 for whole numbers, keep decimals otherwise
  const fmtRateQty = (val) => {
    if (val === undefined || val === null || val === '') return '';
    const n = parseFloat(val);
    if (isNaN(n)) return '';
    if (n % 1 === 0) return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  };

  // Smart amount formatter: rounds to whole numbers (no decimal points)
  const fmtAmt = (val) => {
    if (val === undefined || val === null || val === '') return '';
    const n = parseFloat(val);
    if (isNaN(n)) return '';
    return Math.round(n).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  };

  const saleDetailQtyMatchesItemFilter = (qty, term) => {
    const t = term.trim();
    if (!t) return false;
    const parsedQty = parseFloat(qty || 0);
    if (Number.isNaN(parsedQty)) return false;

    if (/^\d+(\.\d+)?$/.test(t)) {
      const num = parseFloat(t);
      return Math.abs(parsedQty - num) < 0.001;
    }

    return fmtRateQty(parsedQty).includes(t);
  };

  const saleDetailNameMatchesItemFilter = (name, term) => {
    const t = term.trim();
    if (!t) return false;
    return String(name || '').toLowerCase().includes(t.toLowerCase());
  };

  const saleDetailMatchesItemFilter = (detail, term) => {
    const t = term.trim();
    if (!t) return true;
    const name = detail.product?.pro_title || detail.product_name || '';
    return saleDetailNameMatchesItemFilter(name, t);
  };

  const renderHighlightedText = (text, term, nameMatches) => {
    const t = term.trim();
    if (!t || !nameMatches) return text;

    const lowerText = text.toLowerCase();
    const lowerTerm = t.toLowerCase();
    const idx = lowerText.indexOf(lowerTerm);
    if (idx === -1) return text;

    return (
      <>
        {text.slice(0, idx)}
        <Box
          component="span"
          sx={{
            bgcolor: '#fef08a',
            color: '#854d0e',
            fontWeight: 800,
            px: 0.3,
            borderRadius: '3px',
            boxShadow: 'inset 0 0 0 1px #fde047',
          }}
        >
          {text.slice(idx, idx + t.length)}
        </Box>
        {text.slice(idx + t.length)}
      </>
    );
  };

  const renderSaleLineItemsCell = (sale) => {
    const details = getSaleDetailsInAddOrder(sale?.sale_details || []);
    const highlightTerm = (debouncedItem || '').trim();
    const highlightQty = (debouncedQuantity || '').trim();

    if (!details.length) {
      return (
        <Typography sx={{ color: '#94a3b8', fontSize: '0.78rem', fontStyle: 'italic' }}>—</Typography>
      );
    }

    return (
      <Box sx={{ minWidth: 160, maxWidth: 280, display: 'flex', flexDirection: 'column', gap: 0.35 }}>
        {details.map((d, i) => {
          const name = d.product?.pro_title || d.product_name || `Item ${i + 1}`;
          const qty = parseFloat(d.qnty || 0);
          const nameMatches = saleDetailNameMatchesItemFilter(name, highlightTerm);
          const qtyMatches = saleDetailQtyMatchesItemFilter(qty, highlightQty);

          return (
            <Box
              key={d.sale_detail_id || `${sale.sale_id}-${i}`}
              sx={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 1,
                py: 0.35,
                px: 0.5,
                borderBottom: i < details.length - 1 ? '1px dashed #e2e8f0' : 'none',
                bgcolor: qtyMatches && highlightQty ? '#fffbeb' : 'transparent',
                borderRadius: qtyMatches && highlightQty ? '4px' : 0,
              }}
            >
              <Typography
                sx={{
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  color: '#1e293b',
                  lineHeight: 1.3,
                  flex: 1,
                  minWidth: 0,
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                }}
                title={name}
              >
                {renderHighlightedText(name, highlightTerm, nameMatches)}
              </Typography>
              <Box
                sx={{
                  flexShrink: 0,
                  minWidth: 32,
                  px: 0.75,
                  py: 0.2,
                  bgcolor: qtyMatches && highlightQty ? '#fef08a' : '#dbeafe',
                  color: qtyMatches && highlightQty ? '#854d0e' : '#1d4ed8',
                  border: qtyMatches && highlightQty ? '2px solid #facc15' : '1px solid #93c5fd',
                  borderRadius: '4px',
                  fontSize: '0.72rem',
                  fontWeight: 800,
                  textAlign: 'center',
                  lineHeight: 1.2,
                  boxShadow: qtyMatches && highlightQty ? '0 0 0 2px rgba(250, 204, 21, 0.35)' : 'none',
                }}
              >
                {fmtRateQty(qty)}
              </Box>
            </Box>
          );
        })}
      </Box>
    );
  };

  /** Same display name can exist for different accounts (e.g. cus_name "1781"); show id + category/type in the transport picker. */
  const formatTransportAccountLabel = (account) => {
    if (!account) return '';
    return account.cus_name || '';
  };

  // Calculate Total Glass Price (exclusive of ad-ons)
  const calculateGlassTotal = () => {
    const total = productTableData.reduce((sum, p) => {
      const gAmt = p.glass_amount !== undefined && p.glass_amount !== null
        ? parseFloat(p.glass_amount)
        : (parseFloat(p.quantity || 0) * parseFloat(p.rate || 0));
      return sum + (gAmt || 0);
    }, 0);
    return Number(total.toFixed(0));
  };

  // Calculate Total Ad-ons Price
  const calculateAddonsTotal = () => {
    const total = productTableData.reduce((sum, p) => {
      const aAmt = p.addons_amount !== undefined && p.addons_amount !== null
        ? parseFloat(p.addons_amount)
        : (parseFloat(p.quantity || 0) * parseFloat(p.addons_rate || 0));
      return sum + (aAmt || 0);
    }, 0);
    return Number(total.toFixed(0));
  };

  const calculateTotalAmount = () => {
    const total = productTableData.reduce((total, product) => total + (parseFloat(product.amount) || 0), 0);
    return Number(total.toFixed(0));
  };

  // Calculate subtotal (products + transport)
  const calculateSubtotal = () => {
    const productTotal = calculateTotalAmount();
    const transportTotal = calculateTransportTotal();
    const subtotal = productTotal + transportTotal;
    return Number(subtotal.toFixed(0));
  };

  // Get display bill number: B-1 for BILL, O-1 for ORDER, Q-1 for QUOTATION, fallback to sale_id
  const getBillDisplayNo = (sale) => {
    if (sale?.bill_type === 'SALE_RETURN' || sale?.is_return) {
      if (sale?.return_id != null && sale.return_id !== '') return `SR-${sale.return_id}`;
      if (sale?.sale_id) return `${sale.sale_id}`;
      return '';
    }
    const bt = sale?.bill_type || 'BILL';
    if (bt === 'BILL') {
      return sale?.sale_id ? `${sale.sale_id}` : '';
    }
    const bn = sale?.bill_number;
    const prefix = ['ORDER', 'ORDER_TRASH'].includes(bt) ? 'O' : bt === 'QUOTATION' ? 'Q' : 'B';
    return bn ? `${prefix}-${bn}` : `#${sale?.sale_id || ''}`;
  };

  // Calculate grand total
  // For regular sales: products + labour + delivery - discount
  // For SALE_RETURN: products - labour - delivery - discount (charges are deducted from return amount)
  const calculateGrandTotal = () => {
    const productTotal = calculateTotalAmount();
    const labour = parseFloat(paymentData.labour) || 0;
    const cutterAmount = parseFloat(paymentData.cutterAmount) || 0;
    const deliveryCharges = parseFloat(paymentData.deliveryCharges) || 0;
    const transportTotal = calculateTransportTotal();
    const totalDelivery = Math.max(deliveryCharges, transportTotal);
    const fitterTotal = calculateFitterTotal();
    const fittingCharges = parseFloat(paymentData.fittingCharges) || 0;
    const totalFitting = Math.max(fittingCharges, fitterTotal);
    const hardwareAmount = parseFloat(paymentData.hardware) || 0;
    const discount = parseFloat(paymentData.discount) || 0;
    if (billType === 'SALE_RETURN') {
      return Number((productTotal - labour - cutterAmount - totalDelivery - totalFitting - hardwareAmount - discount).toFixed(0));
    }
    return Number((productTotal + labour + cutterAmount + totalDelivery + totalFitting + hardwareAmount - discount).toFixed(0));
  };

  // Calculate balance (grand total - advance payment - total cash received)
  const calculateBalance = () => {
    const grandTotal = calculateGrandTotal();
    const totalCashReceived = parseFloat(paymentData.totalCashReceived) || 0;
    const advance = parseFloat(paymentData.advancePayment) || 0;
    return Number((grandTotal - advance - totalCashReceived).toFixed(0));
  };

  // Handle payment data changes
  const handlePaymentDataChange = (field, value) => {
    setPaymentData(prev => {
      const updated = {
        ...prev,
        [field]: value
      };
      return updated;
    });
  };

  const openLoadOrderDialog = async () => {
    setLoadOrderDialogOpen(true);
    setLoadOrderListLoading(true);
    try {
      const res = await fetch('/api/sales?list=true&bill_type=ORDER', { cache: 'no-store' });
      const data = res.ok ? await res.json() : [];
      setLoadOrderList(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Failed to fetch orders:', error);
      setLoadOrderList([]);
    } finally {
      setLoadOrderListLoading(false);
    }
  };

  // Handle loading an order into the form
  const handleLoadOrder = async (order) => {
    try {
      setLoading(true);

      // Fetch full order details to ensure we have everything
      const response = await fetch(`/api/sales?id=${order.sale_id}`);
      if (!response.ok) throw new Error('Failed to fetch order details');
      const fullOrder = await response.json();

      console.log('📦 Loaded Order:', fullOrder);
      console.log('🔍 ORDER DETAILS:');
      console.log('  Sale ID:', fullOrder.sale_id);
      console.log('  Customer:', fullOrder.customer?.cus_name || 'N/A');
      console.log('  Total Amount:', fullOrder.total_amount);
      console.log('  Payment (Advance):', fullOrder.payment);
      console.log('  Discount:', fullOrder.discount);
      console.log('  Shipping/Delivery:', fullOrder.shipping_amount);
      console.log('  Labour Charges:', fullOrder.labour_charges || fullOrder.labour);
      console.log('  Store ID:', fullOrder.store_id);
      console.log('  Bill Type:', fullOrder.bill_type);
      console.log('  Payment Type:', fullOrder.payment_type);
      console.log('  Reference:', fullOrder.reference);
      console.log('  Order Details/Products:', fullOrder.sale_details);
      if (fullOrder.sale_details && Array.isArray(fullOrder.sale_details)) {
        console.log('  📦 Product Items Count:', fullOrder.sale_details.length);
        fullOrder.sale_details.forEach((item, idx) => {
          console.log(`    Item ${idx + 1}: ${item.product?.pro_title || 'Unknown'} - Qty: ${item.qnty}, Rate: ${item.unit_rate}, Amount: ${item.total_amount}`);
        });
      }

      // Set Customer
      if (fullOrder.customer) {
        setFormSelectedCustomer(fullOrder.customer);
      } else if (fullOrder.cus_id) {
        const customer = customers.find(c => c.cus_id === fullOrder.cus_id);
        if (customer) setFormSelectedCustomer(customer);
      }

      // Set Store
      let selectedStore = null;
      if (fullOrder.store_id) {
        selectedStore = stores.find(s => s.storeid === fullOrder.store_id);
      }

      if (selectedStore) {
        setFormSelectedStore(selectedStore);
      } else if (stores.length > 0) {
        setFormSelectedStore(stores[0]);
        selectedStore = stores[0];
      }

      // Map products
      if (fullOrder.sale_details && Array.isArray(fullOrder.sale_details)) {
        const mappedProducts = fullOrder.sale_details.map((item, index) => {
          const sNo = item.serial_no || item.vehicle_no || (item.size ? item.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) || (index + 1);
          const isTemp = Number(item.is_tempered) === 1 || item.is_tempered === true ? 1 : 0;
          const catalogProd = findCatalogProduct(products, item.pro_id) || item.product;
          const isGeneral =
            item.pro_id === 3 ||
            catalogProd?.pro_title?.toLowerCase().includes('general product') ||
            /^(?:General:\s*|\[General:\s*)/i.test(String(item.size || '').trim());
          const genMatch = String(item.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
          let title = item.product ? item.product.pro_title : 'Unknown Product';
          if (isGeneral && genMatch) {
            title = genMatch[1].split(' - ')[0].trim() || title;
          }
          return {
            id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
            serial_no: sNo,
            pro_id: item.pro_id,
            pro_title: title,
            is_general: isGeneral,
            is_tempered: isTemp,
            quantity: parseFloat(item.qnty || 0),
            rate: parseFloat(item.unit_rate || 0),
            amount: parseFloat(item.total_amount || 0),
            crate: catalogProd ? (catalogProd.pro_crate || '') : '',
            cost_price: getProductCostPrice(catalogProd, isTemp),
            stock: 0, // Stock will need to be fetched or updated
            ...parseSizeDetails(item.size),
            size: item.size || '',
            storeid: fullOrder.store_id, // Map the store ID from the order
            store_name: selectedStore ? selectedStore.store_name : 'Unknown'
          };
        });
        setProductTableData(mappedProducts);
      } else {
        setProductTableData([]);
      }

      // Map Transport Options
      if (fullOrder.transport_details && Array.isArray(fullOrder.transport_details)) {
        const mappedTransport = fullOrder.transport_details.map((item, index) => {
          // Find account name if possible, or use description/placeholder
          // We might need to fetch transport accounts if not loaded, but for now map what we have
          const account = transportAccounts.find(t => t.cus_id === item.account_id);
          return {
            id: Date.now() + index + 100, // Offset ID to avoid collision
            name: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
            amount: 0, // Amount is calculated from delivery charges
            accountId: item.account_id,
            accountName: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account')
          };
        });
        setTransportOptions(mappedTransport);
      } else {
        setTransportOptions([]);
      }

      // Map Fitter Options for loaded order
      if (fullOrder.fitter_details && Array.isArray(fullOrder.fitter_details)) {
        const mappedFitter = fullOrder.fitter_details.map((item, index) => {
          const account = fitterAccounts.find(f => f.cus_id === item.account_id) || item.account;
          return {
            id: Date.now() + index + 200,
            accountId: item.account_id,
            accountName: account ? account.cus_name : 'Fitter Account',
            amount: parseFloat(item.amount) || 0,
            description: `Fitting Charges - ${account?.cus_name || 'Fitter'}`
          };
        });
        setFitterOptions(mappedFitter);
      } else {
        setFitterOptions([]);
      }

      // Set payment & charges data (labour, fitter, discount, delivery, hardware)
      const alreadyPaid = parseFloat(fullOrder.advance_payment || fullOrder.payment || fullOrder.cash_payment || 0);
      const charges = parseLoadedBillCharges(fullOrder);

      setPaymentData(prev => ({
        ...prev,
        advancePayment: alreadyPaid > 0 ? alreadyPaid : '', // Load already paid advance from order
        cash: '', // Clear cash received so user can enter new cash paid today
        bank: '',
        totalCashReceived: 0,
        discount: charges.discount > 0 ? charges.discount : '',
        labour: charges.labour > 0 ? charges.labour : '',
        deliveryCharges: charges.deliveryCharges > 0 ? charges.deliveryCharges : '',
        fittingCharges: charges.fittingCharges > 0 ? charges.fittingCharges : '',
        hardware: charges.hardware > 0 ? charges.hardware : '',
        cutterAmount: charges.cutterAmount > 0 ? charges.cutterAmount : '',
        dcNo: charges.dcNo || prev.dcNo || '',
        notes: charges.cleanedNotes ? `${charges.cleanedNotes} (Ref Order #${fullOrder.sale_id})` : `Ref Order #${fullOrder.sale_id}`,
        isLoadedOrder: true // Flag to indicate if this is a loaded order
      }));

      setLoadedOrderId(fullOrder.sale_id); // Set loaded order ID so when bill is saved, the order is moved to ORDER_TRASH
      setLoadOrderDialogOpen(false);
      showSnackbar(`Order details loaded. Save bill to complete conversion.`, 'info');

    } catch (error) {
      console.error('Error loading order:', error);
      showSnackbar('Failed to load order', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Handle loading a quotation into the form
  const handleLoadQuotation = async (quotation) => {
    try {
      setLoading(true);

      // Fetch full quotation details to ensure we have everything
      const response = await fetch(`/api/sales?id=${quotation.sale_id}`);
      if (!response.ok) throw new Error('Failed to fetch quotation details');
      const fullQuotation = await response.json();

      console.log('📦 Loaded Quotation:', fullQuotation);

      // Set Customer
      if (fullQuotation.customer) {
        setFormSelectedCustomer(fullQuotation.customer);
      } else if (fullQuotation.cus_id) {
        const customer = customers.find(c => c.cus_id === fullQuotation.cus_id);
        if (customer) setFormSelectedCustomer(customer);
      }

      // Set Store
      let selectedStore = null;
      if (fullQuotation.store_id) {
        selectedStore = stores.find(s => s.storeid === fullQuotation.store_id);
      }

      if (selectedStore) {
        setFormSelectedStore(selectedStore);
      } else if (stores.length > 0) {
        setFormSelectedStore(stores[0]);
        selectedStore = stores[0];
      }

      // Map products
      if (fullQuotation.sale_details) {
        const mappedProducts = fullQuotation.sale_details.map((detail, index) => {
          const prod = findCatalogProduct(products, detail.pro_id) || detail.product;
          const parsed = parseSizeDetails(detail.size, prod, formulas);
          const sNo = detail.serial_no || detail.vehicle_no || (detail.size ? detail.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) || (index + 1);
          const isTemp = Number(detail.is_tempered) === 1 || detail.is_tempered === true ? 1 : 0;
          const isGeneral =
            detail.pro_id === 3 ||
            prod?.pro_title?.toLowerCase().includes('general product') ||
            /^(?:General:\s*|\[General:\s*)/i.test(String(detail.size || '').trim());
          const genMatch = String(detail.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
          let title = prod?.pro_title || prod?.pro_name || detail.pro_title || 'Unknown Product';
          if (isGeneral && genMatch) {
            title = genMatch[1].split(' - ')[0].trim() || title;
          }
          return {
            id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
            serial_no: sNo,
            pro_id: detail.pro_id,
            pro_title: title,
            is_general: isGeneral,
            is_tempered: isTemp,
            product: prod,
            storeid: selectedStore?.storeid,
            store_name: selectedStore?.store_name || 'Store',
            quantity: parseFloat(detail.qnty) || 0,
            rate: parseFloat(detail.unit_rate) || 0,
            amount: parseFloat(detail.total_amount) || 0,
            cost_price: getProductCostPrice(prod, isTemp),
            ...parsed,
            size: detail.size || '',
            stock: 0,
            formula: getProductFormula(prod, products, formulas)
          };
        });
        setProductTableData(mappedProducts);
      }

      // Map Transport & Fitter options if present on quotation
      if (fullQuotation.transport_details && Array.isArray(fullQuotation.transport_details)) {
        setTransportOptions(fullQuotation.transport_details.map((item, index) => {
          const account = transportAccounts.find(t => t.cus_id === item.account_id);
          return {
            id: Date.now() + index + 100,
            name: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
            amount: parseFloat(item.amount || 0) || 0,
            accountId: item.account_id,
            accountName: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account')
          };
        }));
      } else {
        setTransportOptions([]);
      }

      if (fullQuotation.fitter_details && Array.isArray(fullQuotation.fitter_details)) {
        setFitterOptions(fullQuotation.fitter_details.map((item, index) => {
          const account = fitterAccounts.find(f => f.cus_id === item.account_id) || item.account;
          return {
            id: Date.now() + index + 200,
            accountId: item.account_id,
            accountName: account ? account.cus_name : 'Fitter Account',
            amount: parseFloat(item.amount) || 0,
            description: `Fitting Charges - ${account?.cus_name || 'Fitter'}`
          };
        }));
      } else {
        setFitterOptions([]);
      }

      // Load all charges from quotation (labour, fitter, discount, delivery, hardware)
      const qCharges = parseLoadedBillCharges(fullQuotation);
      setPaymentData(prev => ({
        ...prev,
        advancePayment: '',
        cash: '',
        bank: '',
        totalCashReceived: 0,
        discount: qCharges.discount > 0 ? qCharges.discount : '',
        labour: qCharges.labour > 0 ? qCharges.labour : '',
        deliveryCharges: qCharges.deliveryCharges > 0 ? qCharges.deliveryCharges : '',
        fittingCharges: qCharges.fittingCharges > 0 ? qCharges.fittingCharges : '',
        hardware: qCharges.hardware > 0 ? qCharges.hardware : '',
        cutterAmount: qCharges.cutterAmount > 0 ? qCharges.cutterAmount : '',
        dcNo: qCharges.dcNo || prev.dcNo || '',
        notes: qCharges.cleanedNotes ? `${qCharges.cleanedNotes} (Ref Quotation #${fullQuotation.sale_id})` : `Ref Quotation #${fullQuotation.sale_id}`,
        isLoadedOrder: false
      }));

      setLoadedOrderId(null);
      setLoadQuotationDialogOpen(false);
      showSnackbar('Quotation loaded successfully with all charges', 'success');

    } catch (error) {
      console.error('Error loading quotation:', error);
      showSnackbar('Failed to load quotation', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Save bill to database
  const handleSaveBill = async (bypass = false, sendWhatsAppAfterSave = false) => {
    const bypassLossCheck = (bypass === true);
    // Pre-auth validation — check these before triggering biometric/PIN
    if ((parseFloat(paymentData.bank || 0)) > 0 && !paymentData.bankAccountId) {
      showSnackbar('Please select a bank account for the bank payment', 'error');
      return;
    }
    // Delivery charges can be saved without transport account (assign later)

    // Check for profit/loss on every product in the bill (skip on returns)
    if (billType !== 'SALE_RETURN' && !bypassLossCheck) {
      const itemsSellingAtLoss = [];
      productTableData.forEach(item => {
        const costPrice = getCartLineCostRate(item, products);
        const salePrice = parseFloat(item.rate || 0);
        console.log(`💰 Loss check: ${item.pro_title} — costPrice=${costPrice}, salePrice=${salePrice}`);
        if (costPrice > 0 && salePrice < costPrice) {
          itemsSellingAtLoss.push({
            pro_title: item.pro_title || `Product #${item.pro_id}`,
            costPrice,
            salePrice
          });
        }
      });

      if (itemsSellingAtLoss.length > 0) {
        setLossItems(itemsSellingAtLoss);
        setLossConfirmOpen(true);
        return; // Stop execution to prompt user
      }
    }

    const hasCash = parseFloat(paymentData.cash || 0) > 0;
    const hasBank = parseFloat(paymentData.bank || 0) > 0;
    if (hasCash || hasBank) {
      const authOk = await requireAuth();
      if (!authOk) return;
    }
    try {
      // If bill type is SALE_RETURN, process it as a return
      if (billType === 'SALE_RETURN') {
        // Customer is required if no invoice is selected
        const returnCustomerId = formSelectedCustomer?.cus_id || selectedSaleForReturnMain?.cus_id;
        if (!returnCustomerId) {
          showSnackbar('Please select a customer to process a return', 'error');
          return;
        }
        if (productTableData.length === 0) {
          showSnackbar('Please add/keep items to return', 'error');
          return;
        }

        const returnCustomerRecord =
          formSelectedCustomer ||
          selectedSaleForReturnMain?.customer ||
          customers.find((c) => c.cus_id === returnCustomerId);
        if (returnCustomerRecord && !isCustomerAccount(returnCustomerRecord, customerCategories)) {
          showSnackbar(
            'Return customer must be a buyer (e.g. Walk-in Customer) — not a Transport/Bank account. Pick the transporter under delivery transport.',
            'error'
          );
          return;
        }

        const deliveryChargesPre = parseFloat(paymentData.deliveryCharges) || 0;
        const linkedReturnSaleId = selectedSaleForReturnMain?.sale_id ?? null;
        if (deliveryChargesPre > 0 && !linkedReturnSaleId) {
          const hasTransport = transportOptions.some((t) => t.accountId);
          if (!hasTransport) {
            showSnackbar(
              'Manual return: add a transport account under delivery (same as a normal sale) before saving.',
              'error'
            );
            return;
          }
          const transportIds = transportOptions.map((t) => parseInt(t.accountId, 10)).filter(Boolean);
          if (transportIds.includes(Number(returnCustomerId))) {
            showSnackbar(
              'Return customer and transport account must be different accounts.',
              'error'
            );
            return;
          }
        }

        // Construct return payload matching /api/sale-returns expectation
        const totalAmount = calculateTotalAmount(); // Based on productTableData
        const discount = parseFloat(paymentData.discount) || 0;
        const labourCharges = parseFloat(paymentData.labour) || 0;
        const deliveryCharges = parseFloat(paymentData.deliveryCharges) || 0;
        const cashReturn = parseFloat(paymentData.cash) || 0;
        const bankReturn = parseFloat(paymentData.bank) || 0;
        const totalReturn = cashReturn + bankReturn; // Total refund amount

        const isEditingReturn = Boolean(editingSale && (editingSale.is_return || editingSale.bill_type === 'SALE_RETURN' || editingSale.return_id));
        const editReturnId = editingSale?.return_id || (typeof editingSale?.sale_id === 'string' ? parseInt(editingSale.sale_id.replace('SR-', '')) : editingSale?.sale_id);

        const returnLines = buildReturnDetailsFromCart(
          getCartItemsInAddOrder(),
          formSelectedStore?.storeid || selectedSaleForReturnMain?.store_id || null
        );
        if (returnLines.length === 0) {
          showSnackbar('Each return line must have quantity greater than zero', 'error');
          return;
        }

        const returnBody = {
          id: isEditingReturn ? editReturnId : undefined,
          return_id: isEditingReturn ? editReturnId : undefined,
          sale_id: selectedSaleForReturnMain ? selectedSaleForReturnMain.sale_id : (editingSale?.actual_sale_id || (typeof editingSale?.sale_id === 'number' ? editingSale?.sale_id : null)),
          cus_id: returnCustomerId,
          total_amount: Number(totalAmount.toFixed(0)),
          discount: Number(discount.toFixed(0)),
          labour_charges: Number(labourCharges.toFixed(0)),
          shipping_amount: Number(deliveryCharges.toFixed(0)),
          loader_id: selectedSaleForReturnMain?.loader_id || editingSale?.loader_id || null,
          payment: Number(totalReturn.toFixed(0)), // The total amount being refunded to customer
          payment_type: bankReturn > 0 ? 'BANK_TRANSFER' : 'CASH', // Use BANK_TRANSFER if there's bank amount
          cash_return: Number(cashReturn.toFixed(0)), // Additional: cash portion
          bank_return: Number(bankReturn.toFixed(0)), // Additional: bank portion
          bank_account_id: paymentData.bankAccountId || null, // Bank account for transfer
          bill_type: 'SALE_RETURN',
          reason: paymentData.notes || 'Returned from Sale Entry',
          reference: paymentData.notes || '',

          // Return details from product table
          return_details: returnLines,
          transport_details: (() => {
            if (deliveryCharges <= 0 || transportOptions.length === 0) return [];
            const totalDel = Math.max(deliveryCharges, calculateTransportTotal());
            return transportOptions.map((transport) => {
              let finalAmt = parseFloat(transport.amount || 0);
              if (finalAmt <= 0 && totalDel > 0) {
                finalAmt = totalDel / transportOptions.length;
              }
              return {
                account_id: transport.accountId,
                amount: finalAmt,
                description: transport.description || 'Transport charges - Sale Return',
              };
            });
          })(),
          updated_by: getCurrentUserId()
        };

        const totalRefund = cashReturn + bankReturn;
        const prevReturnBalance = parseFloat(
          formSelectedCustomer?.cus_balance ??
          selectedSaleForReturnMain?.customer?.cus_balance ?? 0
        );
        const linkedOrigSaleId = selectedSaleForReturnMain?.sale_id
          ?? (editingSale?.actual_sale_id || (typeof editingSale?.sale_id === 'number' ? editingSale.sale_id : null));
        const selectedBankForReturn = bankAccounts.find(
          (b) => String(b.cus_id) === String(paymentData.bankAccountId)
        );
        const optimisticReturnSaleDetails = getCartItemsInAddOrder().map((item, idx) => {
          const sNo = item.serial_no || (idx + 1);
          return {
            sale_detail_id: idx + 1,
            serial_no: sNo,
            vehicle_no: String(sNo),
            pro_id: item.pro_id,
            product: { pro_title: item.pro_title || item.product_name || 'Unknown Product' },
            size: buildCartItemSizeString(item, idx),
            width_in: item.width_in ?? '',
            height_in: item.height_in ?? '',
            calc_width: item.calc_width ?? '',
            calc_height: item.calc_height ?? '',
            pieces: item.pieces || 1,
            comments: item.comments || '',
            selected_addons: item.selected_addons || [],
            qnty: item.quantity,
            unit_rate: item.effective_rate ?? item.rate,
            total_amount: item.amount,
          };
        });

        setCurrentBillData({
          return_id: isEditingReturn ? editReturnId : null,
          sale_id: isEditingReturn ? `SR-${editReturnId}` : null,
          actual_sale_id: linkedOrigSaleId,
          cus_id: returnCustomerId,
          customer: formSelectedCustomer || selectedSaleForReturnMain?.customer || {},
          sale_details: optimisticReturnSaleDetails,
          total_amount: Number(totalAmount.toFixed(0)),
          labour_charges: Number(labourCharges.toFixed(0)),
          shipping_amount: Number(deliveryCharges.toFixed(0)),
          discount: Number(discount.toFixed(0)),
          fitting_charges: 0,
          fitter_amount: 0,
          hardware_amount: 0,
          cutter_amount: 0,
          payment: Number(totalRefund.toFixed(0)),
          cash_refund: Number(cashReturn.toFixed(0)),
          bank_refund: Number(bankReturn.toFixed(0)),
          cash_return: Number(cashReturn.toFixed(0)),
          bank_return: Number(bankReturn.toFixed(0)),
          cash_payment: Number(cashReturn.toFixed(0)),
          bank_payment: Number(bankReturn.toFixed(0)),
          bank_title: selectedBankForReturn?.cus_name || '',
          dc_no: paymentData.dcNo || null,
          reference: paymentData.notes || '',
          notes: paymentData.notes || '',
          bill_type: 'SALE_RETURN',
          is_return: true,
          created_at: new Date().toISOString(),
          previous_balance: prevReturnBalance,
          previous_customer_balance: prevReturnBalance,
        });
        setReceiptDialogOpen(true);

        const response = await fetch('/api/sale-returns', {
          method: isEditingReturn ? 'PUT' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(returnBody),
        });

        if (response.ok) {
          const saleReturnData = await response.json();
          notifyLedgerDataChanged('sale-return');
          if (editingSale) setEditingSale(null);

          setCurrentBillData((prev) => ({
            ...prev,
            ...saleReturnData,
            return_id: saleReturnData.return_id,
            sale_id: `SR-${saleReturnData.return_id}`,
            actual_sale_id: saleReturnData.sale_id ?? prev?.actual_sale_id ?? linkedOrigSaleId,
            sale_details: prev?.sale_details || optimisticReturnSaleDetails,
            customer: formSelectedCustomer || saleReturnData.customer || selectedSaleForReturnMain?.customer || prev?.customer || {},
            payment: Number(totalRefund.toFixed(0)),
            cash_refund: Number(cashReturn.toFixed(0)),
            bank_refund: Number(bankReturn.toFixed(0)),
            cash_return: Number(cashReturn.toFixed(0)),
            bank_return: Number(bankReturn.toFixed(0)),
            cash_payment: Number(cashReturn.toFixed(0)),
            bank_payment: Number(bankReturn.toFixed(0)),
            bill_type: 'SALE_RETURN',
            is_return: true,
            previous_balance: parseFloat(
              saleReturnData.previous_balance ??
              saleReturnData.previous_customer_balance ??
              prevReturnBalance
            ),
            previous_customer_balance: parseFloat(
              saleReturnData.previous_customer_balance ??
              saleReturnData.previous_balance ??
              prevReturnBalance
            ),
            created_at: saleReturnData.created_at || prev?.created_at,
          }));
          showSnackbar('Sale return processed successfully', 'success');

          void (async () => {
            try {
              const detailRes = await fetch(`/api/sale-returns?id=${saleReturnData.return_id}`);
              if (detailRes.ok) {
                const fullReturn = await detailRes.json();
                setCurrentBillData((prev) =>
                  prev?.return_id === fullReturn.return_id
                    ? normalizeReturnForReceipt({
                        ...prev,
                        ...fullReturn,
                        sale_id: `SR-${fullReturn.return_id}`,
                        actual_sale_id: fullReturn.sale_id ?? prev?.actual_sale_id ?? linkedOrigSaleId,
                        cash_refund: prev?.cash_refund ?? cashReturn,
                        bank_refund: prev?.bank_refund ?? bankReturn,
                        cash_payment: prev?.cash_payment ?? cashReturn,
                        bank_payment: prev?.bank_payment ?? bankReturn,
                        bill_type: 'SALE_RETURN',
                        is_return: true,
                      })
                    : prev
                );
              }
            } catch {
              /* local receipt is enough */
            }
          })();

          setTimeout(() => {
            setFormSelectedCustomer(null);
            setFormSelectedProduct(null);
            setFormSelectedStore(null);
            setProductTableData([]);
            setPaymentData({ ...EMPTY_PAYMENT_DATA });
            setSelectedSaleForReturnMain(null);
            setBillType('BILL');
            fetchData({ mode: 'list', silent: true });
          }, 1000);
        } else {
          setReceiptDialogOpen(false);
          setCurrentBillData(null);
          const errorData = await response.json();
          const apiErr = errorData.error || 'Failed to process return';
          showSnackbar(apiErr.replace(/^Failed to (create|update) sale return:\s*/i, ''), 'error');
        }
        return; // Exit function
      }

      // Validation
      if (!formSelectedCustomer) {
        showSnackbar('Please select a customer', 'error');
        return;
      }

      const hardwareAmt = parseFloat(paymentData.hardware || paymentData.hardwareAmount || 0) || 0;
      if (productTableData.length === 0 && hardwareAmt <= 0) {
        showSnackbar('Please add at least one product or enter a hardware amount', 'error');
        return;
      }

      if (!formSelectedStore) {
        showSnackbar('Please select a store', 'error');
        return;
      }

      const totalAmount = calculateTotalAmount();
      const grandTotal = calculateGrandTotal();
      const totalCashReceived = parseFloat(paymentData.totalCashReceived) || 0;
      const advancePayment = parseFloat(paymentData.advancePayment) || 0;
      const finalPaymentTotal = Number((totalCashReceived + advancePayment).toFixed(2)); // Total paid on this bill (advance + cash/bank)

      // Additional validation (allow hardware-only bill when grandTotal > 0 and hardwareAmt > 0)
      if (totalAmount <= 0 && !(hardwareAmt > 0 && grandTotal > 0)) {
        showSnackbar('Total amount must be greater than 0', 'error');
        return;
      }
      // Transport account selection is optional

      if ((parseFloat(paymentData.bank) || 0) > 0 && !paymentData.bankAccountId) {
        showSnackbar('Please select a bank account for the bank payment', 'error');
        return;
      }

      if (isDirectTemperedMode && billType !== 'QUOTATION' && productTableData.length > 0 && !directTemperedCompany?.cus_id) {
        showSnackbar('Please select the Tempering Company / Supplier for this Direct Tempered sale', 'error');
        return;
      }

      console.log('🔍 Frontend - Calculated values:', { totalAmount, grandTotal, totalCashReceived, advancePayment, finalPaymentTotal, billType });
      console.log('📋 Frontend - Payment Data before sending:', paymentData);
      console.log('📊 Frontend - Grand Total Breakdown:', {
        productTotal: calculateTotalAmount(),
        labour: parseFloat(paymentData.labour) || 0,
        deliveryCharges: parseFloat(paymentData.deliveryCharges) || 0,
        discount: parseFloat(paymentData.discount) || 0,
        grandTotal: grandTotal,
        billType: billType,
        message: 'NOTE: Discount is already subtracted in grandTotal, sending discount: 0 to API'
      });

      // Prepare sale data
      const transportTotal = calculateTransportTotal();
      const deliveryCharges = parseFloat(paymentData.deliveryCharges) || 0;
      const totalShippingAmount = Math.max(deliveryCharges, transportTotal);

      // Build split payments array for cash and bank
      const splitPayments = [];
      const cashAmount = parseFloat(paymentData.cash) || 0;
      const bankAmount = parseFloat(paymentData.bank) || 0;

      // Add cash payment if there's any cash
      if (cashAmount > 0) {
        splitPayments.push({
          amount: cashAmount,
          payment_type: 'CASH',
          debit_account_id: null,
          credit_account_id: null,
          reference: 'Cash payment'
        });
      }

      // Add bank payment if there's any bank payment
      if (bankAmount > 0 && paymentData.bankAccountId) {
        splitPayments.push({
          amount: bankAmount,
          payment_type: 'BANK_TRANSFER',
          debit_account_id: paymentData.bankAccountId,
          credit_account_id: null,
          reference: 'Bank payment'
        });
      }

      // Get bank account name for bank_title
      const selectedBankAccount = paymentData.bankAccountId
        ? bankAccounts.find(acc => acc.cus_id === paymentData.bankAccountId)
        : null;

      const labourChargesValue = parseFloat(paymentData.labour) || 0;

      const saleData = {
        cus_id: formSelectedCustomer.cus_id,
        store_id: formSelectedStore.storeid, // Added store_id for multi-store functionality
        total_amount: grandTotal, // Use grand total (already includes discount subtraction)
        discount: parseFloat(paymentData.discount) || 0, // Send actual discount for recording in db and ledger details
        payment: finalPaymentTotal, // Include both cash received and advance payment
        payment_type: splitPayments.length > 0 ? splitPayments[0].payment_type : 'CASH', // Use first payment type or default to CASH
        cash_payment: cashAmount, // Store cash payment in sale record
        bank_payment: bankAmount, // Store bank payment in sale record
        advance_payment: advancePayment, // Store advance payment separately
        previous_balance: parseFloat(formSelectedCustomer?.cus_balance || 0), // Customer balance before this sale
        bank_title: selectedBankAccount?.cus_name || null, // Store bank account name (optional)
        debit_account_id: paymentData.bankAccountId || null,
        credit_account_id: null,
        loader_id: null,
        labour_charges: labourChargesValue, // Include labour charges
        shipping_amount: totalShippingAmount, // Include both transport and delivery charges
        bill_type: billType || 'BILL',
        bill_price_type: billPriceType,
        is_direct_tempered: isDirectTemperedMode,
        company_cus_id: isDirectTemperedMode ? (directTemperedCompany?.cus_id || null) : null,
        cutter_id: selectedCutterId || null,
        cutter_name: selectedCutter?.cutter_name || null,
        cutter_amount: parseFloat(paymentData.cutterAmount) || 0,
        cutter_charges: parseFloat(paymentData.cutterAmount) || 0,
        dc_no: paymentData.dcNo || null,
        fitting_charges: Math.max(parseFloat(paymentData.fittingCharges) || 0, calculateFitterTotal()),
        hardware_amount: parseFloat(paymentData.hardware) || 0,
        fitter_details: fitterOptions.map(fitter => {
          const itemAmt = parseFloat(fitter.amount || 0);
          const totalFit = Math.max(parseFloat(paymentData.fittingCharges) || 0, calculateFitterTotal());
          let finalAmt = itemAmt;
          if (finalAmt <= 0 && fitterOptions.length > 0 && totalFit > 0) {
            finalAmt = totalFit / fitterOptions.length;
          }
          return {
            account_id: fitter.accountId,
            amount: finalAmt,
            description: fitter.description || 'Fitting charges'
          };
        }),
        fitter_name: fitterOptions.map(f => f.accountName).join(', ') || null,
        reference: (() => {
          let refStr = paymentData.notes ? `${paymentData.notes} [${billPriceType}]` : `[${billPriceType}]`;
          const cAmt = parseFloat(paymentData.cutterAmount) || 0;
          if (selectedCutter?.cutter_name) {
            refStr += cAmt > 0 ? ` [Cutter: ${selectedCutter.cutter_name} (Rs. ${cAmt})]` : ` [Cutter: ${selectedCutter.cutter_name}]`;
          } else if (cAmt > 0) {
            refStr += ` [Cutter: (Rs. ${cAmt})]`;
          }
          if (fitterOptions.length > 0) {
            refStr += ` [Fitter: ${fitterOptions.map(f => f.accountName).join(', ')}]`;
          }
          const hwAmt = parseFloat(paymentData.hardware) || 0;
          if (hwAmt > 0) {
            refStr += ` [Hardware: Rs. ${hwAmt}]`;
          }
          if (paymentData.dcNo) {
            refStr += ` [DC: ${paymentData.dcNo}]`;
          }
          return refStr;
        })(),
        is_loaded_order: paymentData.isLoadedOrder || !!loadedOrderId, // Flag to indicate if this is a loaded order
        order_id: loadedOrderId || null, // Pass order_id to backend for direct conversion
        loaded_order_id: loadedOrderId || null,
        sale_details: getCartItemsInAddOrder().map((product, idx) => {
          const sNo = product.serial_no || (idx + 1);
          let baseSize = product.is_general
            ? (`General: ${product.pro_title || 'General Item'}` + (product.comments ? ` - ${product.comments}` : ''))
            : (product.size || '');
          const addonItems = (product.selected_addons || []).map(a => {
            const name = a.name || a.addon?.name;
            const rate = parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || a.rate || 0)) || 0;
            return rate > 0 ? `${name} @ ${rate}` : name;
          }).filter(Boolean);
          if (addonItems.length > 0 && !baseSize.match(/\[(?:Ad-?Ons?|Addons?):/i)) {
            const addonsSummary = `[Ad-Ons: ${addonItems.join(', ')}]`;
            const commentMatch = baseSize.match(/\s*-\s*(.+)$/);
            if (commentMatch) {
              baseSize = baseSize.replace(/\s*-\s*(.+)$/, ` ${addonsSummary} - ${commentMatch[1]}`);
            } else {
              baseSize = baseSize ? `${baseSize} ${addonsSummary}` : addonsSummary;
            }
          }
          const finalSize = baseSize ? (baseSize.includes('[S#:') ? baseSize : `${baseSize} [S#: ${sNo}]`) : `[S#: ${sNo}]`;
          return {
            serial_no: sNo,
            pieces: product.pieces || 1,
            calc_width: product.calc_width || null,
            calc_height: product.calc_height || null,
            pro_id: product.pro_id,
            is_tempered: isDirectTemperedMode ? 1 : (product.is_tempered ? 1 : 0),
            company_qnty: isDirectTemperedMode
              ? ((product.company_qnty !== '' && product.company_qnty !== null && product.company_qnty !== undefined && !Number.isNaN(parseFloat(product.company_qnty)))
                ? parseFloat(product.company_qnty)
                : parseFloat(product.quantity || 0))
              : null,
            company_rate: isDirectTemperedMode
              ? ((product.company_rate !== '' && product.company_rate !== null && product.company_rate !== undefined && !Number.isNaN(parseFloat(product.company_rate)))
                ? parseFloat(product.company_rate)
                : getCartLineCostRate({ ...product, is_tempered: 1 }, products))
              : null,
            vehicle_no: String(sNo),
            size: finalSize,
            qnty: product.quantity,
            unit: 'PCS', // Default unit
            unit_rate: product.effective_rate || product.rate,
            total_amount: product.amount,
            discount: 0,
            cus_id: formSelectedCustomer.cus_id,
            selected_addons: product.selected_addons || [],
            addons_rate: product.addons_rate || 0,
            addons_amount: product.addons_amount || 0
          };
        }),
        addon_details: (() => {
          const map = new Map();
          getCartItemsInAddOrder().forEach(item => {
            const qty = parseFloat(item.quantity) || 0;
            (item.selected_addons || []).forEach(addon => {
              const aId = addon.id || addon.addon_id;
              if (!aId) return;
              const rate = parseFloat(addon.sale_price !== undefined ? addon.sale_price : (addon.addon?.sale_price || addon.rate || 0)) || 0;
              const amount = Number((qty * rate).toFixed(2));
              if (amount <= 0) return;
              if (map.has(aId)) {
                const prev = map.get(aId);
                prev.amount = Number((prev.amount + amount).toFixed(2));
              } else {
                map.set(aId, {
                  addon_id: aId,
                  name: addon.name || addon.addon?.name || `Add-on #${aId}`,
                  account_id: addon.account_id || addon.accountId || addon.account?.cus_id || null,
                  amount: amount
                });
              }
            });
          });
          return Array.from(map.values());
        })(),
        transport_details: transportOptions.map(transport => {
          const itemAmt = parseFloat(transport.amount || 0);
          const totalDel = Math.max(parseFloat(paymentData.deliveryCharges) || 0, calculateTransportTotal());
          let finalAmt = itemAmt;
          if (finalAmt <= 0 && transportOptions.length > 0 && totalDel > 0) {
            finalAmt = totalDel / transportOptions.length;
          }
          return {
            account_id: transport.accountId,
            amount: finalAmt,
            description: transport.description || 'Transport charges - Split from Delivery'
          };
        }),
        split_payments: splitPayments, // Keep split_payments for backward compatibility
        updated_by: getCurrentUserId()
      };

      const isEditing = !!editingSale;
      const cartItems = getCartItemsInAddOrder();

      beginSaving();

      // Use PUT when editing an existing sale, POST for new
      const apiBody = isEditing
        ? {
          ...saleData,
          id: editingSale.sale_id,
          created_at: editingSale.created_at,
          date: editingSale.date || editingSale.created_at,
        }
        : saleData;
      let response;
      let isNetworkFailure = typeof navigator !== 'undefined' && !navigator.onLine;

      if (!isNetworkFailure) {
        try {
          response = await fetch('/api/sales', {
            method: isEditing ? 'PUT' : 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(apiBody),
          });
        } catch (fetchErr) {
          console.warn('Network connection failed when saving sale:', fetchErr);
          isNetworkFailure = true;
        }
      }

      // Offline mode fallback when server cannot be reached
      if (isNetworkFailure || (response && response.status === 0)) {
        const offlineId = saveOfflineSale(saleData);
        refreshOfflineCount();

        if (offlineId) {
          showSnackbar(`⚡ Internet Disconnected! Bill saved locally (${offlineId}). Will auto-upload when online.`, 'warning');

          const offlineBillData = {
            sale_id: offlineId,
            bill_number: offlineId,
            cus_id: formSelectedCustomer.cus_id,
            total_amount: grandTotal,
            discount: parseFloat(paymentData.discount) || 0,
            payment: finalPaymentTotal,
            payment_type: splitPayments.length > 0 ? splitPayments[0].payment_type : 'CASH',
            cash_payment: cashAmount,
            bank_payment: bankAmount,
            advance_payment: advancePayment,
            previous_balance: parseFloat(formSelectedCustomer?.cus_balance || 0),
            bank_title: selectedBankAccount?.cus_name || null,
            shipping_amount: totalShippingAmount,
            bill_type: billType || 'BILL',
            reference: (paymentData.notes ? paymentData.notes + ' ' : '') + `[OFFLINE - Local]`,
            created_at: new Date().toISOString(),
            customer: formSelectedCustomer,
            sale_details: getCartItemsInAddOrder().map((product, index) => {
              const sNo = product.serial_no || (index + 1);
              return {
                sale_detail_id: index + 1,
                serial_no: sNo,
                vehicle_no: String(sNo),
                size: product.size ? `${product.size} [S#: ${sNo}]` : `[S#: ${sNo}]`,
                pro_id: product.pro_id,
                qnty: product.quantity,
                unit: 'PCS',
                unit_rate: product.effective_rate || product.rate,
                total_amount: product.amount,
                product: { pro_title: product.pro_title || 'N/A' },
                comments: product.comments || ''
              };
            }),
            labour: parseFloat(paymentData.labour) || 0,
            notes: paymentData.notes || '',
            isOffline: true
          };

          setCurrentBillData(offlineBillData);
          setReceiptDialogOpen(true);

          // Clear form for next bill entry
          setFormSelectedCustomer(null);
          setFormSelectedProduct(null);
          setFormSelectedStore(null);
          setProductTableData([]);
          setPaymentData({ ...EMPTY_PAYMENT_DATA });
          setTransportOptions([]);
          setNewTransport({ amount: 0, accountId: '' });
          setDirectTemperedCompany(null);
          setBillPriceType('Retail');
          setScreenStack([]);
          setCurrentScreenIndex(-1);
          endSaving();
          return;
        }
      }

      if (response && response.ok) {
        const result = await response.json();
        notifyLedgerDataChanged('sale');

        const savedSaleId = result.sale_id ?? result.id ?? editingSale?.sale_id;
        const resolvedPrevBalance = result.previous_balance !== undefined && result.previous_balance !== null
          ? parseFloat(result.previous_balance)
          : (result.previous_customer_balance !== undefined && result.previous_customer_balance !== null
            ? parseFloat(result.previous_customer_balance)
            : (isEditing && editingSale?.previous_balance !== undefined
              ? parseFloat(editingSale.previous_balance)
              : parseFloat(formSelectedCustomer?.cus_balance || 0)));

        const billDataForPrint = buildSaleReceiptBill({
          saleId: savedSaleId,
          billNumber: result.bill_number ?? null,
          formSelectedCustomer: result.customer || formSelectedCustomer,
          finalPaymentTotal,
          grandTotal,
          paymentData,
          cashAmount,
          bankAmount,
          advancePayment,
          selectedBankAccount,
          totalShippingAmount,
          billType,
          billPriceType,
          cartItems,
          createdAt: result.created_at,
          labourChargesValue,
          previousBalance: resolvedPrevBalance,
        });

        setCurrentBillData(billDataForPrint);
        setReceiptDialogOpen(true);
        endSaving();
        const shouldAutoSendWa =
          sendWhatsAppAfterSave ||
          (waSettings?.is_enabled && waSettings?.auto_send_on_sale && billType !== 'QUOTATION');
        if (shouldAutoSendWa) {
          const customerPhoneForAutoSend = formSelectedCustomer?.cus_phone_no || formSelectedCustomer?.cus_phone_no2 || null;
          setTimeout(() => {
            void handleSendWhatsApp(
              billDataForPrint,
              customerPhoneForAutoSend,
              'receipt-preview',
              { silentIfNoPhone: !sendWhatsAppAfterSave }
            );
          }, 500);
        }

        void (async () => {
          if (!savedSaleId) return;
          try {
            const detailRes = await fetch(`/api/sales?id=${savedSaleId}`);
            if (detailRes.ok) {
              const fullBill = await detailRes.json();
              setCurrentBillData((prev) => (
                prev?.sale_id === (fullBill.sale_id ?? savedSaleId)
                  ? {
                    ...prev,
                    ...fullBill,
                    previous_balance: prev.previous_balance ?? fullBill.previous_balance,
                    customer: {
                      ...(prev.customer || {}),
                      ...(fullBill.customer || {}),
                      cus_phone_no: fullBill.customer?.cus_phone_no || prev.customer?.cus_phone_no,
                      cus_phone_no2: fullBill.customer?.cus_phone_no2 || prev.customer?.cus_phone_no2,
                    },
                  }
                  : prev
              ));
            }
          } catch {
            /* local receipt is enough */
          }
        })();

        const draftIdToDelete = currentDraftId;
        const orderIdToFinalize = loadedOrderId;
        if (orderIdToFinalize) setLoadedOrderId(null);
        if (draftIdToDelete) setCurrentDraftId(null);

        void (async () => {
          if (draftIdToDelete) {
            try {
              await fetch(`/api/draft-sales?id=${draftIdToDelete}`, { method: 'DELETE' });
              if (typeof fetchDrafts === 'function') fetchDrafts();
            } catch (e) {
              console.error('Failed to delete hold bill after sale completion:', e);
            }
          }
        })();

        upsertSaleInList({
          ...billDataForPrint,
          cash_payment: cashAmount,
          bank_payment: bankAmount,
          advance_payment: advancePayment,
          labour_charges: labourChargesValue,
        });
        if (formSelectedCustomer?.cus_id) {
          const nextBal = Number((
            parseFloat(formSelectedCustomer.cus_balance || 0)
            - parseFloat(grandTotal || 0)
            + cashAmount
            + bankAmount
          ).toFixed(2));
          setCustomers((prev) => prev.map((c) => (
            c.cus_id === formSelectedCustomer.cus_id ? { ...c, cus_balance: nextBal } : c
          )));
        }

        // If we were editing, clear edit state and return to list
        if (editingSale) {
          setEditingSale(null);
          setFormSelectedCustomer(null);
          setFormSelectedProduct(null);
          setFormSelectedStore(null);
          setProductTableData([]);
          setPaymentData({ ...EMPTY_PAYMENT_DATA });
          setTransportOptions([]);
          setBillType('BILL');
          setBillPriceType('Retail');
          setDirectTemperedCompany(null);
          setCurrentView('list');
          fetchData({ mode: 'list', silent: true });
          showSnackbar('Sale updated successfully! Ledger adjusted.', 'success');
          return;
        }

        // After successful sale creation, restore previous screen state if available
        if (currentScreenIndex > 0) {
          // There's a previous screen - restore it
          console.log('✅ Sale created! Restoring previous screen...');
          const previousIndex = currentScreenIndex - 1;
          const previousState = screenStack[previousIndex];

          // Trim stack to remove current and any forward screens
          const trimmedStack = screenStack.slice(0, currentScreenIndex);

          console.log('📚 Trimmed screen stack from', screenStack.length, 'to', trimmedStack.length);

          // Set new stack and restore previous state
          setScreenStack(trimmedStack);
          setCurrentScreenIndex(previousIndex);
          restoreScreenState(previousState);

          showSnackbar(`✅ Sale created! Restored previous screen (${previousState.customerName})`, 'success');
        } else {
          // No previous screen - clear form to start fresh
          console.log('✅ Sale created! No previous screen, clearing form...');
          setFormSelectedCustomer(null);
          setFormSelectedProduct(null);
          setFormSelectedStore(null);
          setProductTableData([]);
          setPaymentData({ ...EMPTY_PAYMENT_DATA });
          setTransportOptions([]);
          setNewTransport({ amount: 0, accountId: '' });
          setDirectTemperedCompany(null);
          setBillPriceType('Retail');

          // Reset screen stack for next sale only if we're at index 0
          setScreenStack([]);
          setCurrentScreenIndex(-1);
          showSnackbar('✅ Sale created! Form cleared for next entry', 'success');
        }
      } else if (response) {
        if (!isEditing) {
          setReceiptDialogOpen(false);
          setCurrentBillData(null);
        }
        const errorData = await response.json();
        console.error('❌ API Error Response:', errorData);
        console.error('❌ Response Status:', response.status);
        showSnackbar(errorData.error || `Failed to save bill (${response.status})`, 'error');
      }
    } catch (error) {
      if (!editingSale) {
        setReceiptDialogOpen(false);
        setCurrentBillData(null);
      }
      console.error('❌ Error saving bill:', error);
      console.error('❌ Error details:', error.message);
      showSnackbar(`Failed to save bill: ${error.message}`, 'error');
    } finally {
      endSaving();
    }
  };

  // Fetch only what the initial view needs (create form vs sales list)
  useEffect(() => {
    const viewParam = searchParams?.get('view');
    const typeParam = searchParams?.get('type');
    let saleReturnFlag = false;
    try {
      saleReturnFlag = typeof window !== 'undefined' && localStorage.getItem('openSaleReturnCreate') === '1';
    } catch (e) {
      // ignore
    }
    const isCreate = viewParam === 'create' || typeParam === 'return' || saleReturnFlag;

    if (isCreate) {
      fetchFormReferenceData(true);
      setListLoading(false);
      return;
    }

    fetchListFilterData();
  }, []);

  // Load missing data when switching between list and create views (skip initial mount)
  const viewSwitchInitializedRef = useRef(false);
  useEffect(() => {
    if (!viewSwitchInitializedRef.current) {
      viewSwitchInitializedRef.current = true;
      return;
    }

    if (currentView === 'create' && !dataLoadedRef.current.form) {
      fetchFormReferenceData(true);
    } else if (currentView === 'list') {
      if (!dataLoadedRef.current.form && !dataLoadedRef.current.listFilters) {
        fetchListFilterData();
      }
    }
  }, [currentView]);

  // Lazy-load cities/categories when opening customer or product dialogs
  useEffect(() => {
    if (customerPopupOpen || showAddProductPopup) {
      fetchDialogLookups();
    }
  }, [customerPopupOpen, showAddProductPopup]);

  // Open create view preconfigured for Sale Return when flagged (from /dashboard/sale-returns)
  useEffect(() => {
    try {
      const flag = typeof window !== 'undefined' ? localStorage.getItem('openSaleReturnCreate') : null;
      if (flag === '1') {
        setCurrentView('create');
        setBillType('SALE_RETURN');
        localStorage.removeItem('openSaleReturnCreate');
      }
    } catch (e) {
      // ignore
    }
  }, []);

  // Auto-calculate total cash received when cash, bank, or advance payment changes
  useEffect(() => {
    const cash = parseFloat(paymentData.cash) || 0;
    const bank = parseFloat(paymentData.bank) || 0;
    const totalCashReceived = cash + bank;

    setPaymentData(prev => ({
      ...prev,
      totalCashReceived: totalCashReceived
    }));
  }, [paymentData.cash, paymentData.bank]);

  // Auto-save screen stack (debounced so typing/cart changes don't freeze the form)
  useEffect(() => {
    if (currentScreenIndex < 0) return undefined;
    const timer = window.setTimeout(() => {
      setScreenStack((prev) => {
        if (!prev[currentScreenIndex]) return prev;
        const next = [...prev];
        next[currentScreenIndex] = captureScreenState();
        return next;
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [formSelectedCustomer, formSelectedStore, productTableData, paymentData, billType, currentScreenIndex]);

  // Transport functions
  /** @param {unknown} [categoriesForLookup] — pass fresh list from loadData to avoid empty state on first run */
  /** @param {unknown} [typesForLookup] */
  const fetchTransportAccounts = async (providedCustomers = null, categoriesForLookup, typesForLookup) => {
    try {
      let accountsData = providedCustomers;

      if (!accountsData) {
        const response = await fetch('/api/customers?dropdown=true');
        if (response.ok) {
          const customersResponse = await response.json();
          accountsData = customersResponse.value || customersResponse;
        }
      }

      if (Array.isArray(accountsData)) {
        const categorySource = Array.isArray(categoriesForLookup) ? categoriesForLookup : customerCategories;
        const typeSource = Array.isArray(typesForLookup) ? typesForLookup : customerTypes;

        const categoryMap = new Map();
        categorySource.forEach((cat) => {
          categoryMap.set(cat.cus_cat_id, (cat.cus_cat_title || '').trim().toLowerCase());
        });

        const norm = (s) => (s || '').trim().toLowerCase();
        const isTransportLabel = (n) => {
          if (!n) return false;
          return n === 'transport' || n === 'transporter' || n === 'transporters';
        };
        /** Any field labeled Cargo excludes the account (avoids Cargo category + Transport type still appearing). */
        const isCargoLabel = (n) => {
          if (!n) return false;
          if (n === 'cargo' || n === 'cargos') return true;
          return n.split(/[\s/&,-]+/)[0] === 'cargo';
        };

        const getCategoryTitle = (account) => {
          const emb = account.customer_category?.cus_cat_title;
          if (emb != null && String(emb).trim() !== '') return norm(emb);
          const fromMap = categoryMap.get(account.cus_category);
          if (fromMap) return fromMap;
          const c = categorySource.find((x) => x.cus_cat_id === account.cus_category);
          return c?.cus_cat_title ? norm(c.cus_cat_title) : '';
        };

        const getTypeTitle = (account) => {
          const emb = account.customer_type?.cus_type_title;
          if (emb != null && String(emb).trim() !== '') return norm(emb);
          const t = typeSource.find((ty) => ty.cus_type_id === account.cus_type);
          return t?.cus_type_title ? norm(t.cus_type_title) : '';
        };

        const isFitterLabel = (n) => {
          if (!n) return false;
          return n.includes('fitter') || n.includes('fitting');
        };

        // Transport only: must have Transport/Transporter on category or type, and no Cargo on either field
        const transportAccountsData = accountsData.filter((account) => {
          const cat = getCategoryTitle(account);
          const typ = getTypeTitle(account);
          if (isCargoLabel(cat) || isCargoLabel(typ)) return false;
          return isTransportLabel(cat) || isTransportLabel(typ);
        });

        // Fitter accounts: category is Fitter only
        const fitterAccountsData = accountsData.filter((account) => {
          const cat = getCategoryTitle(account);
          return isFitterLabel(cat);
        });

        // Batch state updates to avoid multiple re-renders
        setTransportAccounts(transportAccountsData);
        setFitterAccounts(fitterAccountsData);

        // Update the current screen with the new transport accounts (synchronous)
        if (currentScreenIndex >= 0 && screenStack[currentScreenIndex]) {
          const updatedState = {
            ...screenStack[currentScreenIndex],
            transportAccounts: transportAccountsData.map(t => ({ ...t })),
            transportOptions: transportOptions.map(t => ({ ...t })),
            timestamp: new Date().toLocaleTimeString()
          };
          const newStack = [...screenStack];
          newStack[currentScreenIndex] = updatedState;
          setScreenStack(newStack);
        }
      } else {
        setTransportAccounts([]);
      }
    } catch (error) {
      console.error('❌ Error fetching transport accounts:', error);
      setTransportAccounts([]);
    }
  };

  // Update transport accounts when customers, categories, or types change (types required to resolve labels)
  useEffect(() => {
    if (customers.length > 0 && customerCategories.length > 0 && customerTypes.length > 0 && !isRestoringScreen) {
      fetchTransportAccounts(customers);
    }
  }, [customers, customerCategories, customerTypes, isRestoringScreen]);

  // Filter customers by category and type for bank accounts
  const filterBankAccountsByCategory = (customers, customerCategories, customerTypes) => {
    console.log('🔍 Filtering bank accounts for sales:');
    console.log('  - Available customers:', customers.length);
    console.log('  - Available categories:', customerCategories.length);
    console.log('  - Available types:', customerTypes.length);

    // Bank accounts: BOTH category AND type must contain "bank"
    // Exclude generic "Bank Account" master account (only show specific ones)
    const filteredBankAccounts = customers.filter(customer => {
      const categoryInfo = customerCategories.find(cat => cat.cus_cat_id === customer.cus_category);
      const typeInfo = customerTypes.find(t => t.cus_type_id === customer.cus_type);
      const hasBank = categoryInfo && categoryInfo.cus_cat_title.toLowerCase().includes('bank');
      const hasBank2 = typeInfo && typeInfo.cus_type_title.toLowerCase().includes('bank');
      // Exclude the generic "Bank Account" entry - only show specific bank names
      const isNotGeneric = customer.cus_name && !['Bank Account', 'Bank', 'Bank Accounts'].includes(customer.cus_name.trim());
      return hasBank && hasBank2 && isNotGeneric;
    });

    console.log(`✅ Filtered ${filteredBankAccounts.length} bank accounts (BOTH category AND type contain 'bank', excluding generic)`);
    return filteredBankAccounts;
  };

  // Bank accounts functions
  const fetchBankAccounts = async (providedCustomers = null) => {
    try {
      let accountsData = providedCustomers;

      if (!accountsData) {
        const response = await fetch('/api/customers?dropdown=true');
        if (response.ok) {
          const customersResponse = await response.json();
          accountsData = customersResponse.value || customersResponse;
        }
      }

      if (Array.isArray(accountsData) && customerCategories.length > 0 && customerTypes.length > 0) {
        // Filter bank accounts using category + type validation
        let bankAccountsData = filterBankAccountsByCategory(accountsData, customerCategories, customerTypes);

        // Remove duplicates based on cus_id to ensure no bank appears twice
        const seenIds = new Set();
        bankAccountsData = bankAccountsData.filter(account => {
          if (seenIds.has(account.cus_id)) {
            console.log(`⚠️ Duplicate bank account detected: ${account.cus_name} (ID: ${account.cus_id})`);
            return false;
          }
          seenIds.add(account.cus_id);
          return true;
        });

        console.log('🏦 Bank accounts found (after deduplication):', bankAccountsData.length);
        setBankAccounts(bankAccountsData);
      } else {
        console.warn('⚠️ Cannot filter bank accounts - missing data');
        setBankAccounts([]);
      }
    } catch (error) {
      console.error('❌ Error fetching bank accounts:', error);
      setBankAccounts([]);
    }
  };

  const handleAddTransport = () => {
    // Amount validation removed as it is calculated from delivery charges
    if (!newTransport.accountId) {
      showSnackbar('Please select a transport account', 'error');
      return;
    }

    // Find the selected account details
    const selectedAccount = transportAccounts.find(account => account.cus_id === parseInt(newTransport.accountId));

    const transport = {
      id: Date.now(),
      name: selectedAccount ? formatTransportAccountLabel(selectedAccount) : 'Unknown Account',
      amount: 0, // Amount will be calculated from delivery charges
      accountId: newTransport.accountId,
      accountName: selectedAccount ? formatTransportAccountLabel(selectedAccount) : 'Unknown Account'
    };

    setTransportOptions(prev => [...prev, transport]);
    setNewTransport({ amount: 0, accountId: '' });
    showSnackbar('Transport option added', 'success');
  };

  const handleRemoveTransport = (transportId) => {
    setTransportOptions(prev => prev.filter(transport => transport.id !== transportId));
    showSnackbar('Transport option removed', 'success');
  };

  const calculateTransportTotal = () => {
    const total = transportOptions.reduce((sum, transport) => {
      const amount = parseFloat(transport.amount) || 0;
      return sum + amount;
    }, 0);
    return total;
  };

  const handleAddFitter = () => {
    if (!newFitter.accountId) {
      showSnackbar('Please select a fitter account', 'error');
      return;
    }
    const amt = parseFloat(newFitter.amount) || parseFloat(paymentData.fittingCharges) || 0;
    const selectedAccount = fitterAccounts.find(account => account.cus_id === parseInt(newFitter.accountId)) || customers.find(c => c.cus_id === parseInt(newFitter.accountId));

    const fitter = {
      id: Date.now(),
      accountId: newFitter.accountId,
      accountName: selectedAccount ? selectedAccount.cus_name : 'Fitter Account',
      amount: amt,
      description: `Fitting Charges - ${selectedAccount?.cus_name || 'Fitter'}`
    };

    setFitterOptions(prev => [...prev, fitter]);
    setNewFitter({ amount: '', accountId: '' });
    showSnackbar('Fitter option added', 'success');
  };

  const handleRemoveFitter = (fitterId) => {
    setFitterOptions(prev => prev.filter(f => f.id !== fitterId));
    showSnackbar('Fitter option removed', 'success');
  };

  const calculateFitterTotal = () => {
    return fitterOptions.reduce((sum, fitter) => {
      const amount = parseFloat(fitter.amount) || 0;
      return sum + amount;
    }, 0);
  };

  // Customer creation functions
  const [customerTypeOpen, setCustomerTypeOpen] = useState(false);
  const customerTypeInputRef = useRef(null);
  const customerNameInputRef = useRef(null);

  // Open customer popup and focus Account Name first (do NOT pre-select Account Type)
  const handleOpenCustomerPopup = (preferredType = 'customer') => {
    setNewCustomer(prev => ({ ...prev, cus_type: '' }));
    setCustomerPopupOpen(true);
    // ensure Account Type dropdown is closed and focus the Account Name input after mount
    setTimeout(() => {
      setCustomerTypeOpen(false);
      setTimeout(() => customerNameInputRef.current?.focus(), 50);
    }, 80);
  };

  const handleCloseCustomerPopup = () => {
    setCustomerPopupOpen(false);
    setCustomerTypeOpen(false);
    setEditingCustomer(false);
    setNewCustomer({ ...EMPTY_CUSTOMER_FORM });
  };

  const handleOpenEditCustomer = () => {
    if (!formSelectedCustomer) return;
    setNewCustomer({
      ...EMPTY_CUSTOMER_FORM,
      cus_name: formSelectedCustomer.cus_name || '',
      cus_phone_no: formSelectedCustomer.cus_phone_no || '',
      cus_phone_no2: formSelectedCustomer.cus_phone_no2 || '',
      cus_address: formSelectedCustomer.cus_address || '',
      cus_reference: formSelectedCustomer.cus_reference || '',
      cus_account_info: formSelectedCustomer.cus_account_info || '',
      other: formSelectedCustomer.other || '',
      cus_category: formSelectedCustomer.cus_category || '',
      cus_type: formSelectedCustomer.cus_type || '',
      cus_balance: formSelectedCustomer.cus_balance ?? '',
      CNIC: formSelectedCustomer.CNIC || '',
      NTN_NO: formSelectedCustomer.NTN_NO || '',
      name_urdu: formSelectedCustomer.name_urdu || '',
      city_id: formSelectedCustomer.city_id || ''
    });
    setEditingCustomer(true);
    setCustomerPopupOpen(true);
  };

  // Handle adding product quickly from sale page
  const handleAddProductQuick = async (e) => {
    e?.preventDefault();
    if (!addProductFormData.pro_title.trim()) { showSnackbar('Product title is required', 'error'); return; }
    if (!addProductFormData.cat_id) { showSnackbar('Category is required', 'error'); return; }
    if (!addProductFormData.sub_cat_id) { showSnackbar('Subcategory is required', 'error'); return; }
    setIsAddingProduct(true);
    try {
      const response = await fetch('/api/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(addProductFormData)
      });
      if (response.ok) {
        const newProduct = await response.json();
        setProducts(prev => [newProduct, ...prev]);
        setShowAddProductPopup(false);
        setAddProductFormData({ pro_title: '', pro_description: '', cat_id: '', sub_cat_id: '', pro_crate: '', pro_sale_price: '', pro_baser_price: '', pro_cost_price: '', pro_stock_qnty: '', pro_unit: '', pro_packing: '', low_stock_quantity: '10' });
        setProductCatInput('');
        setProductSubCatInput('');
        showSnackbar('Product added successfully!', 'success');
      } else {
        const err = await response.json();
        showSnackbar(err.error || 'Failed to add product', 'error');
      }
    } catch (error) {
      showSnackbar('Error adding product', 'error');
    } finally {
      setIsAddingProduct(false);
    }
  };

  const handleAddProductCategory = async (e) => {
    e?.preventDefault();
    if (!addProductCategoryName.trim()) { showSnackbar('Category name is required', 'error'); return; }
    setIsAddingProductCategory(true);
    try {
      const response = await fetch('/api/categories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cat_name: addProductCategoryName.trim() })
      });
      if (response.ok) {
        const newCat = await response.json();
        setProductCategories(prev => [newCat, ...prev]);
        setShowAddProductCategoryPopup(false);
        setAddProductCategoryName('');
        showSnackbar('Product category added successfully!', 'success');
      } else {
        const err = await response.json();
        showSnackbar(err.error || 'Failed to add category', 'error');
      }
    } catch (error) {
      showSnackbar('Error adding category', 'error');
    } finally {
      setIsAddingProductCategory(false);
    }
  };

  const handleAddProductSubCategory = async (e) => {
    e?.preventDefault();
    if (!addProductSubCategoryFormData.sub_cat_name.trim()) { showSnackbar('Subcategory name is required', 'error'); return; }
    if (!addProductSubCategoryFormData.cat_id) { showSnackbar('Category is required', 'error'); return; }
    setIsAddingProductSubCategory(true);
    try {
      const response = await fetch('/api/subcategories', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(addProductSubCategoryFormData)
      });
      if (response.ok) {
        const newSubCat = await response.json();
        setProductSubcategories(prev => [newSubCat, ...prev]);
        setShowAddProductSubCategoryPopup(false);
        setAddProductSubCategoryFormData({ sub_cat_name: '', cat_id: '' });
        showSnackbar('Product subcategory added successfully!', 'success');
      } else {
        const err = await response.json();
        showSnackbar(err.error || 'Failed to add subcategory', 'error');
      }
    } catch (error) {
      showSnackbar('Error adding subcategory', 'error');
    } finally {
      setIsAddingProductSubCategory(false);
    }
  };

  const handleCreateCustomer = async () => {
    // Validate required fields
    if (!newCustomer.cus_name.trim()) {
      showSnackbar('Customer name is required', 'error');
      return;
    }
    if (!newCustomer.cus_phone_no.trim()) {
      showSnackbar('Phone number is required', 'error');
      return;
    }

    // Validate phone number format (basic validation)
    const phoneRegex = /^[0-9+\-\s()]+$/;
    if (!phoneRegex.test(newCustomer.cus_phone_no.trim())) {
      showSnackbar('Please enter a valid phone number', 'error');
      return;
    }
    if (!newCustomer.cus_category) {
      showSnackbar('Customer category is required', 'error');
      return;
    }
    if (!newCustomer.cus_type) {
      showSnackbar('Customer type is required', 'error');
      return;
    }

    // Allow duplicate phone numbers — do not block creation by phone number.

    try {
      setIsSavingCustomer(true);
      const customerData = {
        cus_name: newCustomer.cus_name.trim(),
        cus_phone_no: newCustomer.cus_phone_no.trim(),
        cus_phone_no2: (newCustomer.cus_phone_no2 || '').trim(),
        cus_address: (newCustomer.cus_address || '').trim(),
        cus_reference: (newCustomer.cus_reference || '').trim(),
        cus_account_info: (newCustomer.cus_account_info || '').trim(),
        other: (newCustomer.other || '').trim(),
        cus_category: newCustomer.cus_category,
        cus_type: newCustomer.cus_type,
        cus_balance: parseFloat(newCustomer.cus_balance) || 0,
        CNIC: (newCustomer.CNIC || '').trim(),
        NTN_NO: (newCustomer.NTN_NO || '').trim(),
        name_urdu: (newCustomer.name_urdu || '').trim(),
        city_id: newCustomer.city_id || null
      };

      if (editingCustomer) {
        customerData.id = formSelectedCustomer.cus_id;
      }

      const response = await fetch('/api/customers', {
        method: editingCustomer ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customerData),
      });

      if (response.ok) {
        showSnackbar(editingCustomer ? 'Customer updated successfully' : 'Customer created successfully', 'success');
        handleCloseCustomerPopup();
        await refreshCustomersDropdown();
        // Update selected customer with new data if editing
        if (editingCustomer) {
          const updatedCustomers = await fetch('/api/customers?dropdown=true').then(r => r.json());
          const updated = (updatedCustomers.data || updatedCustomers).find(c => c.cus_id === formSelectedCustomer.cus_id);
          if (updated) setFormSelectedCustomer(updated);
        }
      } else {
        const errorData = await response.json();
        showSnackbar(errorData.error || errorData.message || (editingCustomer ? 'Error updating customer' : 'Error creating customer'), 'error');
      }
    } catch (error) {
      console.error('Error creating customer:', error);
      showSnackbar('Error creating customer', 'error');
    } finally {
      setIsSavingCustomer(false);
    }
  };

  const applySalesListData = (salesList, returnsList) => {
    const returnsMapped = (returnsList || []).map(ret => ({
      ...ret,
      sale_id: `SR-${ret.return_id}`,
      actual_sale_id: ret.sale_id,
      is_return: true,
      bill_type: 'SALE_RETURN',
      total_amount: Number(ret.total_amount) || 0,
      discount: Number(ret.discount) || 0,
      shipping_amount: Number(ret.shipping_amount) || 0,
      labour_charges: Number(ret.labour_charges) || 0,
      payment: Number(ret.payment) || 0,
      payment_type: ret.payment_type,
      created_at: ret.created_at,
      updated_at: ret.updated_at,
      customer: ret.customer,
      sale_details: (ret.return_details || []).map(d => ({
        ...d,
        product: d.product,
        product_name: d.product?.pro_title,
        qnty: Number(d.qnty || d.return_quantity || 0),
        unit_rate: Number(d.unit_rate || 0),
        total_amount: Number(d.total_amount || d.return_amount || 0)
      }))
    }));

    const combined = [...(salesList || []), ...returnsMapped];
    combined.sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
    setSales(combined);
  };

  const upsertSaleInList = (row) => {
    if (!row?.sale_id) return;
    setSales((prev) => {
      const without = (prev || []).filter((s) => s.sale_id !== row.sale_id);
      return [row, ...without];
    });
  };

  const fetchSalesList = async (silent = false) => {
    try {
      listAbortRef.current?.abort();
      const ac = new AbortController();
      listAbortRef.current = ac;
      if (!silent) setListLoading(true);

      const params = new URLSearchParams({
        list: 'true',
        page: String(listPage),
        pageSize: String(listPageSize),
      });
      if (debouncedSearch.trim()) params.set('q', debouncedSearch.trim());
      if (debouncedItem.trim()) params.set('item', debouncedItem.trim());
      if (debouncedQuantity.trim()) params.set('quantity', debouncedQuantity.trim());
      if (debouncedNotes.trim()) params.set('notes', debouncedNotes.trim());
      if (filterCustomer) params.set('cus_id', filterCustomer);
      if (filterBillType) params.set('bill_type', filterBillType);
      if (filterStore) params.set('store_id', filterStore);
      if (filterPaymentType) params.set('payment_type', filterPaymentType);
      if (dateFrom) params.set('from', dateFrom);
      if (dateTo) params.set('to', dateTo);
      if (debouncedMinAmount !== '') params.set('min_amount', debouncedMinAmount);
      if (debouncedMaxAmount !== '') params.set('max_amount', debouncedMaxAmount);
      if (debouncedAmount !== '') params.set('amount', debouncedAmount);
      if (filterBalanceStatus) params.set('balance', filterBalanceStatus);
      if (sortBy) params.set('sort_by', sortBy);
      if (sortOrder) params.set('sort_order', sortOrder);

      const res = await fetch(`/api/sales?${params.toString()}`, {
        cache: 'no-store',
        signal: ac.signal,
      });

      if (!res.ok) throw new Error('Failed to load sales');

      const payload = await res.json();
      if (ac.signal.aborted) return;

      const rows = Array.isArray(payload?.data)
        ? payload.data
        : (Array.isArray(payload) ? payload : []);
      const total = Number(payload?.total);
      setSales(rows);
      setListTotal(Number.isFinite(total) ? total : rows.length);
      dataLoadedRef.current.list = true;

      if (rows.length === 0 && Number.isFinite(total) && total > 0 && listPage > 1) {
        setListPage(1);
      }
    } catch (salesError) {
      if (salesError?.name === 'AbortError') return;
      console.error('Sales/Returns fetch error:', salesError);
      setSales([]);
      setListTotal(0);
    } finally {
      if (!silent) setListLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(searchTerm);
      setDebouncedItem(filterItem);
      setDebouncedQuantity(filterQuantity);
      setDebouncedNotes(filterNotes);
      setDebouncedAmount(filterAmount);
      setDebouncedMinAmount(filterMinAmount);
      setDebouncedMaxAmount(filterMaxAmount);
    }, 350);
    return () => clearTimeout(t);
  }, [searchTerm, filterItem, filterQuantity, filterNotes, filterAmount, filterMinAmount, filterMaxAmount]);

  const listUrlView = searchParams?.get('view') || '';
  const listUrlType = searchParams?.get('type') || '';
  const salesListEffectKey = [
    currentView,
    listPage,
    listPageSize,
    debouncedSearch,
    debouncedItem,
    debouncedQuantity,
    debouncedNotes,
    filterCustomer,
    filterBillType,
    filterStore,
    filterPaymentType,
    debouncedAmount,
    debouncedMinAmount,
    debouncedMaxAmount,
    filterBalanceStatus,
    dateFrom,
    dateTo,
    sortBy,
    sortOrder,
    listUrlView,
    listUrlType,
  ].join('\u0001');

  useEffect(() => {
    if (currentView !== 'list') return;
    if (listUrlView === 'create' || listUrlType === 'return') return;
    const filterKey = [
      debouncedSearch,
      debouncedItem,
      debouncedQuantity,
      debouncedNotes,
      filterCustomer,
      filterBillType,
      filterStore,
      filterPaymentType,
      debouncedAmount,
      debouncedMinAmount,
      debouncedMaxAmount,
      filterBalanceStatus,
      dateFrom,
      dateTo,
      sortBy,
      sortOrder,
      listPageSize,
    ].join('|');

    if (listFilterKeyRef.current !== filterKey) {
      listFilterKeyRef.current = filterKey;
      if (listPage !== 1) {
        setListPage(1);
        return;
      }
    }

    fetchSalesList();
  }, [salesListEffectKey]);

  const handlePageChange = (newPage) => {
    const totalPages = Math.max(1, Math.ceil(listTotal / listPageSize));
    const target = Math.max(1, Math.min(newPage, totalPages));
    setListPage(target);
    tableContainerRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const fetchListFilterData = async () => {
    if (dataLoadedRef.current.form || dataLoadedRef.current.listFilters) return;

    try {
      const [customersRes, storesRes] = await Promise.all([
        fetch('/api/customers?dropdown=true&lite=true'),
        fetch('/api/stores')
      ]);

      if (customersRes.ok) {
        const customersResponse = await customersRes.json();
        const customersData = customersResponse.value || customersResponse;
        setCustomers(Array.isArray(customersData) ? customersData : []);
      } else {
        setCustomers([]);
      }

      if (storesRes.ok) {
        const storesResponse = await storesRes.json();
        const storesData = storesResponse.data || storesResponse;
        setStores(Array.isArray(storesData) ? storesData : []);
      } else {
        setStores([]);
      }

      dataLoadedRef.current.listFilters = true;
    } catch (error) {
      console.error('Error fetching list filter data:', error);
    }
  };

  const fetchFormReferenceData = async (silent = false) => {
    if (dataLoadedRef.current.form) return;
    if (formFetchInFlightRef.current) {
      await formFetchInFlightRef.current;
      return;
    }

    const runFetch = async () => {
      try {
        if (!silent) setFormRefLoading(true);

        const needCustomers = !dataLoadedRef.current.customersFull;
        const needProducts = products.length === 0;
        const needCustomerTypes = customerTypes.length === 0;
        const needStores = stores.length === 0;
        const needCustomerCategories = customerCategories.length === 0;

        const [customersRes, productsRes, customerTypesRes, storesRes, customerCategoriesRes, formulasRes] = await Promise.all([
          needCustomers ? fetch('/api/customers?dropdown=true') : Promise.resolve(null),
          needProducts ? fetch('/api/products?dropdown=true&noStoreStock=true') : Promise.resolve(null),
          needCustomerTypes ? fetch('/api/customer-types') : Promise.resolve(null),
          needStores ? fetch('/api/stores') : Promise.resolve(null),
          needCustomerCategories ? fetch('/api/customer-category') : Promise.resolve(null),
          fetch('/api/formulas')
        ]);

        let customersArrayForRefetch = customers.length > 0 ? customers : null;
        let parsedCustomerCategories = customerCategories.length > 0 ? customerCategories : null;
        let parsedCustomerTypes = customerTypes.length > 0 ? customerTypes : null;

        if (customersRes) {
          if (customersRes.ok) {
            const customersResponse = await customersRes.json();
            const customersData = customersResponse.value || customersResponse;
            const customersArray = Array.isArray(customersData) ? customersData : [];
            customersArrayForRefetch = customersArray;
            setCustomers(customersArray);
            dataLoadedRef.current.customersFull = true;
          } else {
            setCustomers([]);
          }
        }

        if (productsRes) {
          if (productsRes.ok) {
            const productsData = await productsRes.json();
            const list = Array.isArray(productsData) ? productsData : (productsData?.products || productsData?.data || []);
            setProducts(list);
          } else {
            console.error('Failed to load products for sale form:', productsRes.status);
            setProducts([]);
          }
        }

        if (customerTypesRes) {
          if (customerTypesRes.ok) {
            const customerTypesResponse = await customerTypesRes.json();
            const customerTypesData = customerTypesResponse.value || customerTypesResponse;
            parsedCustomerTypes = Array.isArray(customerTypesData) ? customerTypesData : (customerTypesData || []);
            setCustomerTypes(parsedCustomerTypes);
          }
        }

        if (storesRes) {
          if (storesRes.ok) {
            const storesResponse = await storesRes.json();
            const storesData = storesResponse.data || storesResponse;
            setStores(Array.isArray(storesData) ? storesData : []);
          } else {
            setStores([]);
          }
        }

        if (customerCategoriesRes) {
          if (customerCategoriesRes.ok) {
            const customerCategoriesData = await customerCategoriesRes.json();
            parsedCustomerCategories = Array.isArray(customerCategoriesData) ? customerCategoriesData : (customerCategoriesData || []);
            setCustomerCategories(parsedCustomerCategories);
          } else {
            setCustomerCategories([]);
          }
        }

        if (formulasRes && formulasRes.ok) {
          const formulasData = await formulasRes.json();
          setFormulas(Array.isArray(formulasData) ? formulasData : []);
        }

        if (customersArrayForRefetch && customersArrayForRefetch.length > 0) {
          fetchBankAccounts(customersArrayForRefetch);
          fetchTransportAccounts(customersArrayForRefetch, parsedCustomerCategories, parsedCustomerTypes);
        }

        dataLoadedRef.current.form = true;
        dataLoadedRef.current.listFilters = true;
      } catch (error) {
        console.error('Error fetching form reference data:', error);
        if (!silent) showSnackbar('Error fetching data', 'error');
      } finally {
        if (!silent) setFormRefLoading(false);
      }
    };

    formFetchInFlightRef.current = runFetch();
    try {
      await formFetchInFlightRef.current;
    } finally {
      formFetchInFlightRef.current = null;
    }
  };

  const fetchDialogLookups = async () => {
    if (dataLoadedRef.current.dialogLookups) return;

    try {
      const [citiesRes, categoriesRes, subcategoriesRes] = await Promise.all([
        fetch('/api/cities'),
        fetch('/api/categories'),
        fetch('/api/subcategories')
      ]);

      if (citiesRes.ok) {
        const citiesData = await citiesRes.json();
        setCities(citiesData || []);
      }
      if (categoriesRes.ok) {
        const categoriesData = await categoriesRes.json();
        setProductCategories(categoriesData || []);
      }
      if (subcategoriesRes.ok) {
        const subcategoriesData = await subcategoriesRes.json();
        setProductSubcategories(subcategoriesData || []);
      }

      dataLoadedRef.current.dialogLookups = true;
    } catch (error) {
      console.error('Error fetching dialog lookups:', error);
    }
  };

  const refreshCustomersDropdown = async () => {
    try {
      const customersRes = await fetch('/api/customers?dropdown=true');
      if (!customersRes.ok) return;

      const customersResponse = await customersRes.json();
      const customersData = customersResponse.value || customersResponse;
      const customersArray = Array.isArray(customersData) ? customersData : [];
      setCustomers(customersArray);
      dataLoadedRef.current.customersFull = true;
      fetchBankAccounts(customersArray);
      fetchTransportAccounts(customersArray, customerCategories, customerTypes);
    } catch (error) {
      console.error('Error refreshing customers:', error);
    }
  };

  const fetchData = async (options = {}) => {
    const { mode = 'all', silent = false } = typeof options === 'object' ? options : { silent: !!options };

    if (mode === 'list') {
      await fetchSalesList(silent);
    } else if (mode === 'create') {
      await fetchFormReferenceData(silent);
    } else {
      await fetchSalesList(silent);
      await fetchFormReferenceData(silent);
      await fetchDialogLookups();
    }
  };

  // Re-fetch after dev hot reload when React state resets but module re-executes
  useEffect(() => {
    if (lastBootIdRef.current === salesPageBootId) return;
    lastBootIdRef.current = salesPageBootId;

    dataLoadedRef.current = { list: false, form: false, listFilters: false, dialogLookups: false, customersFull: false };
    setSales([]);
    setListTotal(0);
    setListPage(1);

    if (currentView === 'list') {
      fetchListFilterData();
    } else {
      fetchFormReferenceData(true);
    }
  }, [salesPageBootId, currentView]);

  // ======================== DRAFT SALES FUNCTIONS ========================
  // Fetch all drafts
  const fetchDrafts = async () => {
    try {
      const response = await fetch('/api/draft-sales');
      if (response.ok) {
        const draftsList = await response.json();
        setDrafts(Array.isArray(draftsList) ? draftsList : []);
        console.log('📝 Drafts loaded:', draftsList.length);
      } else {
        console.error('❌ Failed to fetch drafts');
        setDrafts([]);
      }
    } catch (error) {
      console.error('❌ Error fetching drafts:', error);
      setDrafts([]);
    }
  };

  useEffect(() => {
    fetchDrafts();
  }, []);

  // Save current form as draft
  const resolveBillWhatsAppPhone = useCallback((bill, customPhone) => {
    if (customPhone) {
      return formatWhatsAppPhone(customPhone) || resolveCustomerWhatsAppPhone({ cus_phone_no: customPhone });
    }
    let phone = resolveCustomerWhatsAppPhone(bill?.customer);
    if (phone) return phone;
    const cusId = bill?.cus_id ?? bill?.customer?.cus_id;
    if (cusId && customers?.length) {
      const row = customers.find((c) => Number(c.cus_id) === Number(cusId));
      phone = resolveCustomerWhatsAppPhone(row);
      if (phone) return phone;
    }
    return null;
  }, [customers]);

  const buildWhatsAppBillCaption = useCallback((bill) => {
    if (!bill) return '';
    const header = waSettings?.custom_caption || 'Assalam-o-Alaikum, here is your bill from Zain Traders Mandi Bahauddin. Thank you for your business! Ph: 0302-2133218, 0347-7743218';
    const billNo = getBillDisplayNo(bill);
    const custName = bill.customer?.cus_name || bill.cus_name || 'Walking Customer';

    const billValue = parseFloat(bill.total_amount || 0);
    const cashPayment = parseFloat(bill.cash_payment || (bill.payment && !bill.bank_payment ? bill.payment : 0) || 0);
    const bankPayment = parseFloat(bill.bank_payment || 0);
    const advancePayment = parseFloat(bill.advance_payment || 0);
    const totalPaid = parseFloat(bill.payment !== undefined && bill.payment !== null ? bill.payment : (cashPayment + bankPayment + advancePayment));
    const billBalance = billValue - totalPaid;

    const rawPrevBal = parseFloat(
      bill.previous_balance !== undefined && bill.previous_balance !== null
        ? bill.previous_balance
        : (bill.previous_customer_balance !== undefined && bill.previous_customer_balance !== null
          ? bill.previous_customer_balance
          : (bill.customer?.cus_balance ?? 0))
    ) || 0;

    const isWalkin = !bill.customer || !bill.cus_id ||
      String(bill.customer?.cus_name || '').toLowerCase().includes('walking') ||
      String(bill.customer?.cus_name || '').toLowerCase().includes('walkin') ||
      String(bill.customer?.cus_name || '').toLowerCase() === 'customer';

    const hasPrevBal = !isWalkin || Math.abs(rawPrevBal) > 0.009;
    const prevBal = rawPrevBal;
    const totalBalance = prevBal - billBalance;

    const fmt = (num) => Math.round(Number(num) || 0).toLocaleString('en-US');

    let text = `${header}`;
    if (billNo) text += `\nInvoice #${billNo}`;
    if (custName) text += `\nCustomer: ${custName}`;
    text += `\nCurrent Bill: Rs. ${fmt(billValue)}`;
    text += `\nPayment: Rs. ${fmt(totalPaid)}`;
    text += `\nBill Balance: Rs. ${fmt(billBalance)}`;

    if (hasPrevBal) {
      text += `\nPrevious Balance: Rs. ${fmt(prevBal)}`;
      text += `\nTotal Balance: Rs. ${fmt(totalBalance)}`;
    }

    return text;
  }, [waSettings, getBillDisplayNo]);

  const handleSendWhatsApp = async (bill, customPhone, elementId = 'receipt-preview', options = {}) => {
    const { silentIfNoPhone = false } = options || {};
    try {
      setIsSendingWhatsApp(true);
      const { captureElementToCanvas } = await import('@/lib/whatsapp-local');
      let phone = resolveBillWhatsAppPhone(bill, customPhone);
      if (!phone) {
        if (silentIfNoPhone) {
          return;
        }
        const manual = window.prompt(
          'Customer phone is missing or invalid.\nEnter WhatsApp number (e.g. 0302-2133218):',
          formatCustomerPhoneDisplay(bill?.customer) !== 'N/A' ? formatCustomerPhoneDisplay(bill?.customer) : ''
        );
        if (!manual?.trim()) {
          showSnackbar('WhatsApp cancelled — phone number required', 'info');
          return;
        }
        phone = formatWhatsAppPhone(manual) || resolveCustomerWhatsAppPhone({ cus_phone_no: manual });
        if (!phone) {
          showSnackbar('Invalid phone number. Use format 03XX-XXXXXXX', 'error');
          return;
        }
      }

      const caption = buildWhatsAppBillCaption(bill);

      // Locate invoice element to capture (wait briefly if dialog is still mounting)
      const findTarget = () =>
        document.getElementById(elementId) ||
        document.getElementById('receipt-preview') ||
        document.getElementById('printable-invoice') ||
        document.getElementById('whatsapp-invoice-render') ||
        document.getElementById('printable-invoice-a4');

      let targetEl = findTarget();
      if (!targetEl) {
        for (let attempt = 0; attempt < 6 && !targetEl; attempt++) {
          await new Promise((r) => setTimeout(r, 200));
          targetEl = findTarget();
        }
      }

      if (!targetEl) {
        showSnackbar('Could not find invoice preview to capture image', 'error');
        return;
      }

      showSnackbar('Capturing receipt and sending via Green API...', 'info');
      const canvas = await captureElementToCanvas(targetEl);
      if (!canvas) {
        showSnackbar('Failed to capture receipt image', 'error');
        return;
      }

      // Use compressed JPEG so invoice upload stays fast and well under Vercel's 4.5MB limit
      const base64Image = canvas.toDataURL('image/jpeg', 0.88);
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          image: base64Image,
          caption,
          bill_no: getBillDisplayNo(bill),
          customer_name: bill?.customer?.cus_name || '',
          total_amount: bill?.total_amount,
          previous_balance: bill?.previous_balance,
          payment: bill?.payment,
        }),
      });

      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = { error: rawText?.slice(0, 180) || `HTTP ${res.status}` };
      }
      if (res.ok && data.success) {
        showSnackbar(`📲 WhatsApp receipt sent successfully via Green API to ${phone}!`, 'success');
      } else {
        const errMsg = data?.error || `Failed to send WhatsApp message via Green API (HTTP ${res.status})`;
        console.error('Green API dispatch error:', errMsg);
        showSnackbar(`❌ ${errMsg}`, 'error');
      }
    } catch (err) {
      console.error('Error sending WhatsApp:', err);
      showSnackbar(`❌ WhatsApp error: ${err.message}`, 'error');
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const escapePrintHtml = (value) =>
    String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const formatSaleItemsForListPrint = (sale) => {
    const details = sale?.sale_details || [];
    if (!details.length) return '—';

    return details
      .map((d, i) => {
        const name = d.product?.pro_title || d.product_name || `Item ${i + 1}`;
        const qty = fmtRateQty(d.qnty);
        return `<div class="item-row">
          <span class="item-name">${escapePrintHtml(name)}</span>
          <span class="item-qty">${escapePrintHtml(qty)}</span>
        </div>`;
      })
      .join('');
  };

  const getSalesListFilterSummary = () => {
    const parts = [];
    if (searchTerm) parts.push(`Search: ${searchTerm}`);
    if (filterCustomer) {
      const customer = customers.find((c) => c.cus_id?.toString() === filterCustomer);
      parts.push(`Customer: ${customer?.cus_name || filterCustomer}`);
    }
    if (filterBillType) parts.push(`Bill type: ${filterBillType}`);
    if (filterStore) parts.push(`Store: ${filterStore}`);
    if (filterPaymentType) parts.push(`Payment: ${filterPaymentType}`);
    if (filterItem) parts.push(`Item: ${filterItem}`);
    if (filterQuantity) parts.push(`Qty: ${filterQuantity}`);
    if (filterNotes) parts.push(`Notes: ${filterNotes}`);
    if (filterAmount) parts.push(`Amount: ${filterAmount}`);
    if (filterMinAmount) parts.push(`Min: ${filterMinAmount}`);
    if (filterMaxAmount) parts.push(`Max: ${filterMaxAmount}`);
    if (filterBalanceStatus) parts.push(`Balance: ${filterBalanceStatus}`);
    if (dateFrom) parts.push(`From: ${dateFrom}`);
    if (dateTo) parts.push(`To: ${dateTo}`);
    return parts.length ? parts.join(' | ') : 'All sales (no filters applied)';
  };

  const buildSalesListPrintHTML = (rows) => {
    const filterLine = getSalesListFilterSummary();
    const printedAt = new Date().toLocaleString('en-GB');
    const totalAmount = rows.reduce((sum, sale) => sum + parseFloat(sale.total_amount || 0), 0);
    const totalDiscount = rows.reduce((sum, sale) => sum + parseFloat(sale.discount || 0), 0);
    const totalShipping = rows.reduce((sum, sale) => sum + parseFloat(sale.shipping_amount || 0), 0);
    const totalPayment = rows.reduce((sum, sale) => sum + parseFloat(sale.payment || 0), 0);
    const totalBalance = rows.reduce(
      (sum, sale) => sum + (parseFloat(sale.total_amount || 0) - parseFloat(sale.payment || 0)),
      0
    );

    const tableRows = rows
      .map((sale, index) => {
        const balance = parseFloat(sale.total_amount || 0) - parseFloat(sale.payment || 0);
        const saleId = sale.is_return ? `#SR-${sale.return_id}` : `#${getBillDisplayNo(sale) || sale.sale_id}`;
        const billType = sale.bill_type || 'BILL';
        const isReturn = billType === 'SALE_RETURN' || sale.is_return;
        const balanceClass = balance > 0 ? 'balance-due' : balance < 0 ? 'balance-credit' : '';

        return `
          <tr class="${index % 2 === 0 ? 'row-even' : 'row-odd'}">
            <td class="col-id">${escapePrintHtml(saleId)}</td>
            <td class="col-customer">${escapePrintHtml(sale.customer?.cus_name || 'N/A')}</td>
            <td class="col-items">${formatSaleItemsForListPrint(sale)}</td>
            <td class="col-ref">${escapePrintHtml(sale.reference || '—')}</td>
            <td class="num col-total">${fmtAmt(sale.total_amount)}</td>
            <td class="num">${fmtAmt(sale.discount)}</td>
            <td class="num">${fmtAmt(sale.shipping_amount)}</td>
            <td class="num col-payment">${fmtAmt(sale.payment)}</td>
            <td class="num col-balance ${balanceClass}">${fmtAmt(balance)}</td>
            <td class="c col-type ${isReturn ? 'type-return' : 'type-bill'}">${escapePrintHtml(billType)}</td>
            <td class="c col-date">${formatDatePK(sale?.created_at) || '—'}</td>
          </tr>`;
      })
      .join('');

    return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>Sales List Report</title>
<style>
  @page { size: A4 landscape; margin: 10mm; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: Arial, Helvetica, sans-serif;
    color: #1e293b;
    background: #fff;
    font-size: 9px;
    line-height: 1.35;
    -webkit-print-color-adjust: exact;
    print-color-adjust: exact;
  }
  .page { width: 100%; margin: 0 auto; }

  .company-header {
    text-align: center;
    border-bottom: 2px solid #000;
    padding-bottom: 8px;
    margin-bottom: 10px;
  }
  .company-header .urdu-name {
    font-size: 20px;
    font-weight: 700;
    direction: rtl;
    margin-bottom: 2px;
  }
  .company-header .urdu-address {
    font-size: 11px;
    direction: rtl;
    color: #333;
    margin-bottom: 3px;
  }
  .company-header .phone { font-size: 10px; color: #444; margin-bottom: 6px; }
  .company-header .doc-title {
    font-size: 13px;
    font-weight: 800;
    letter-spacing: 2px;
    text-transform: uppercase;
    border-top: 1px solid #ccc;
    padding-top: 6px;
  }

  .report-bar {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 12px;
    margin-bottom: 8px;
    font-size: 9px;
  }
  .report-bar .filters {
    flex: 1;
    padding: 6px 8px;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
  }
  .report-bar .filters strong { color: #475569; }
  .report-bar .stats {
    display: flex;
    gap: 6px;
    flex-shrink: 0;
  }
  .stat-box {
    border: 1px solid #94a3b8;
    padding: 5px 10px;
    text-align: center;
    min-width: 72px;
    background: #fff;
  }
  .stat-box .lbl {
    font-size: 7px;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: #64748b;
    margin-bottom: 2px;
  }
  .stat-box .val { font-size: 11px; font-weight: 800; }
  .stat-box.balance .val { color: #15803d; font-size: 12px; }

  .list-label {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 5px 8px;
    background: #f1f5f9;
    border: 1px solid #cbd5e1;
    border-bottom: none;
    font-size: 9px;
    font-weight: 700;
    color: #1e293b;
  }

  .sales-table {
    width: 100%;
    border-collapse: collapse;
    table-layout: fixed;
    font-size: 8.5px;
  }
  .sales-table thead th {
    background: #1e3a5f;
    color: #fff;
    font-weight: 700;
    padding: 6px 5px;
    border: 1px solid #1e3a5f;
    text-align: left;
    font-size: 8px;
    text-transform: uppercase;
    letter-spacing: 0.03em;
  }
  .sales-table thead th.num { text-align: right; }
  .sales-table thead th.c { text-align: center; }
  .sales-table tbody td {
    padding: 5px 5px;
    border: 1px solid #cbd5e1;
    vertical-align: top;
    word-wrap: break-word;
  }
  .sales-table tbody tr.row-even td { background: #fff; }
  .sales-table tbody tr.row-odd td { background: #f8fafc; }
  .sales-table .col-id { width: 5%; font-weight: 700; color: #1d4ed8; white-space: nowrap; }
  .sales-table .col-customer { width: 11%; font-weight: 600; }
  .sales-table .col-items { width: 20%; vertical-align: top; }
  .item-row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 6px;
    padding: 2px 0;
    border-bottom: 1px dashed #e2e8f0;
    font-size: 8px;
  }
  .item-row:last-child { border-bottom: none; }
  .item-name { font-weight: 600; color: #1e293b; flex: 1; min-width: 0; }
  .item-qty {
    flex-shrink: 0;
    font-weight: 800;
    color: #1d4ed8;
    background: #dbeafe;
    border: 1px solid #93c5fd;
    border-radius: 2px;
    padding: 1px 5px;
    font-size: 7.5px;
  }
  .sales-table .col-ref { width: 9%; color: #64748b; font-size: 8px; }
  .sales-table .col-total { width: 7%; font-weight: 800; }
  .sales-table .num { text-align: right; white-space: nowrap; font-weight: 600; }
  .sales-table .col-payment { color: #15803d; font-weight: 700; }
  .sales-table .col-balance { font-weight: 800; font-size: 9px; }
  .sales-table .balance-due { color: #be185d; }
  .sales-table .balance-credit { color: #15803d; }
  .sales-table .c { text-align: center; }
  .sales-table .col-type { font-size: 7.5px; font-weight: 700; }
  .sales-table .type-bill { color: #15803d; }
  .sales-table .type-return { color: #dc2626; }
  .sales-table .col-date { width: 7%; white-space: nowrap; color: #64748b; font-size: 8px; }

  .sales-table tfoot td {
    padding: 7px 5px;
    border: 1px solid #1e3a5f;
    font-weight: 800;
    background: #e2e8f0;
    font-size: 9px;
  }
  .sales-table tfoot .num { text-align: right; }
  .sales-table tfoot .balance-total {
    background: #dcfce7;
    color: #15803d;
    font-size: 10px;
  }

  .print-footer {
    margin-top: 8px;
    padding-top: 6px;
    border-top: 1px solid #cbd5e1;
    display: flex;
    justify-content: space-between;
    font-size: 8px;
    color: #94a3b8;
  }

  @media print {
    thead { display: table-header-group; }
    tfoot { display: table-footer-group; }
    tr { page-break-inside: avoid; }
  }
</style></head><body>
  <div class="page">
    <header class="company-header">
      <div class="company-name" style="font-size: 18px; font-weight: 900; color: #0f172a; margin-bottom: 0px; line-height: 1.1;">ZAIN TRADERS</div>
      <div class="company-sub" style="font-size: 11px; font-weight: 700; color: #475569; letter-spacing: 0.05em; text-transform: uppercase; margin-bottom: 3px;">Mandi Bahauddin</div>
      <div class="urdu-name" style="font-family:'Noto Nastaliq Urdu','Jameel Noori Nastaleeq','Urdu Typesetting',serif !important; font-size: 16px; margin-bottom: 2px;">${COMPANY.nameUr || 'زین ٹریڈرز منڈی بہاؤالدین'}</div>
      <div class="urdu-address" style="font-size: 11px; color: #475569; margin-bottom: 2px;">${COMPANY.address || 'Phalia Road , Near Aljannat Petrol pump M.B.Din.'}</div>
      <div class="phone">${INVOICE_STORE_PHONE_LINE.replace('Ph:- ', 'Ph: ')}</div>
      <div class="doc-title">Sales List Report</div>
    </header>

    <div class="report-bar">
      <div class="filters">
        <strong>Printed:</strong> ${escapePrintHtml(printedAt)} &nbsp;|&nbsp;
        <strong>Filters:</strong> ${escapePrintHtml(filterLine)}
      </div>
      <div class="stats">
        <div class="stat-box"><div class="lbl">Records</div><div class="val">${rows.length}</div></div>
        <div class="stat-box"><div class="lbl">Total</div><div class="val">${fmtAmt(totalAmount)}</div></div>
        <div class="stat-box"><div class="lbl">Received</div><div class="val">${fmtAmt(totalPayment)}</div></div>
        <div class="stat-box balance"><div class="lbl">Balance</div><div class="val">${fmtAmt(totalBalance)}</div></div>
      </div>
    </div>

    <div class="list-label">
      <span>Sales List</span>
      <span>${rows.length} row${rows.length === 1 ? '' : 's'}</span>
    </div>

    <table class="sales-table">
      <thead>
        <tr>
          <th>Sale ID</th>
          <th>Customer</th>
          <th>Items &amp; Qty</th>
          <th>Reference</th>
          <th class="num">Total</th>
          <th class="num">Discount</th>
          <th class="num">Shipping</th>
          <th class="num">Payment</th>
          <th class="num">Balance</th>
          <th class="c">Bill Type</th>
          <th class="c">Date</th>
        </tr>
      </thead>
      <tbody>${tableRows}</tbody>
      <tfoot>
        <tr>
          <td colspan="4"><strong>TOTALS (${rows.length} sales)</strong></td>
          <td class="num">${fmtAmt(totalAmount)}</td>
          <td class="num">${fmtAmt(totalDiscount)}</td>
          <td class="num">${fmtAmt(totalShipping)}</td>
          <td class="num">${fmtAmt(totalPayment)}</td>
          <td class="num balance-total">${fmtAmt(totalBalance)}</td>
          <td colspan="2"></td>
        </tr>
      </tfoot>
    </table>

    <footer class="print-footer">
      <span>Zain Traders</span>
      <span>Generated: ${escapePrintHtml(printedAt)}</span>
    </footer>
  </div>
  <script>window.onload=function(){setTimeout(function(){window.print();},300);};</script>
</body></html>`;
  };

  const handlePrintSalesList = () => {
    const rows = filteredSales;
    if (!rows.length) {
      showSnackbar('No sales to print on this page.', 'warning');
      return;
    }
    const printWindow = window.open('', '_blank', 'width=1100,height=800');
    if (!printWindow) {
      showSnackbar('Pop-up blocked. Allow pop-ups to print the sales list.', 'error');
      return;
    }
    printWindow.document.write(buildSalesListPrintHTML(rows));
    printWindow.document.close();
  };

  const latestStateRef = useRef();
  useEffect(() => {
    latestStateRef.current = {
      productTableData,
      formSelectedCustomer,
      formSelectedStore,
      paymentData,
      billType,
      transportOptions,
      currentDraftId
    };
  });

  useEffect(() => {
    return () => {
      const state = latestStateRef.current;
      if (state && state.productTableData && state.productTableData.length > 0 && state.formSelectedStore) {
        const formState = {
          customer: state.formSelectedCustomer,
          store: state.formSelectedStore,
          products: state.productTableData,
          paymentData: state.paymentData,
          billType: state.billType,
          transportOptions: state.transportOptions
        };

        // Always use POST — PUT handler only toggles is_active and would deactivate the draft
        const endpoint = '/api/draft-sales';

        const payload = {
          ...(state.currentDraftId ? { draft_id: state.currentDraftId } : {}),
          store_id: state.formSelectedStore.storeid,
          cus_id: state.formSelectedCustomer?.cus_id || null,
          form_state: formState,
          updated_by: 6
        };

        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
          keepalive: true
        }).catch(err => console.error('Error auto-saving draft on unmount:', err));
      }
    };
  }, []);

  const autoHoldIfActive = async () => {
    if (productTableData && productTableData.length > 0 && formSelectedStore) {
      await handleSaveDraft();
    }
  };

  const handleSaveDraft = async () => {
    try {
      if (!formSelectedStore) {
        showSnackbar('Please select a store before saving draft', 'error');
        return;
      }

      // Collect form data
      const formState = {
        customer: formSelectedCustomer,
        store: formSelectedStore,
        products: productTableData,
        paymentData: paymentData,
        billType: billType,
        transportOptions: transportOptions
      };

      setIsSavingDraft(true);

      // Always use POST — the API's POST handler supports both create and update
      // (when draft_id is provided). The PUT handler is only for toggling is_active.
      const endpoint = '/api/draft-sales';

      const payload = {
        ...(currentDraftId ? { draft_id: currentDraftId } : {}),
        store_id: formSelectedStore.storeid,
        cus_id: formSelectedCustomer?.cus_id || null,
        form_state: formState,
        updated_by: 6
      };

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });

      if (response.ok) {
        const savedDraft = await response.json();
        setCurrentDraftId(savedDraft.draft_id);
        showSnackbar(`✅ Draft saved as ${savedDraft.draft_code}`, 'success');

        // Refresh drafts list
        await fetchDrafts();
      } else {
        const error = await response.json();
        showSnackbar(`Failed to save draft: ${error.error}`, 'error');
      }
    } catch (error) {
      console.error('❌ Error saving draft:', error);
      showSnackbar(`Error saving draft: ${error.message}`, 'error');
    } finally {
      setIsSavingDraft(false);
    }
  };

  // F9 = Hold bill
  useEffect(() => {
    const handleF9 = (e) => {
      if (e.key === 'F9') {
        e.preventDefault();
        handleSaveDraft().then(() => clearFormState());
      }
    };
    window.addEventListener('keydown', handleF9);
    return () => window.removeEventListener('keydown', handleF9);
  }, [handleSaveDraft, clearFormState]);

  // Load draft into form
  const handleLoadDraft = async (draft) => {
    try {
      setLoading(true);
      await autoHoldIfActive();

      // Get full draft details
      const response = await fetch(`/api/draft-sales?id=${draft.draft_id}`);
      if (!response.ok) throw new Error('Failed to load draft');

      const fullDraft = await response.json();
      const formState = JSON.parse(fullDraft.form_state_json);

      console.log('📖 Loading draft:', formState);

      // Restore form state
      if (formState.customer) {
        setFormSelectedCustomer(formState.customer);
      }
      if (formState.store) {
        setFormSelectedStore(formState.store);
      }
      if (formState.products) {
        setProductTableData(formState.products);
      }
      if (formState.paymentData) {
        setPaymentData(normalizePaymentData(formState.paymentData));
      }
      if (formState.billType) {
        setBillType(formState.billType);
      }
      if (formState.transportOptions) {
        setTransportOptions(formState.transportOptions);
      }

      setCurrentDraftId(draft.draft_id);
      setDraftModalOpen(false);

      showSnackbar(`✅ Draft ${draft.draft_code} loaded successfully`, 'success');
    } catch (error) {
      console.error('❌ Error loading draft:', error);
      showSnackbar(`Failed to load draft: ${error.message}`, 'error');
    } finally {
      setLoading(false);
    }
  };

  // Delete draft
  const handleDeleteDraft = async (draftId, draftCode) => {
    try {
      const response = await fetch(`/api/draft-sales?id=${draftId}`, {
        method: 'DELETE'
      });

      if (response.ok) {
        showSnackbar(`✅ Draft ${draftCode} deleted`, 'success');

        // Clear current draft if it's the one being deleted
        if (currentDraftId === draftId) {
          setCurrentDraftId(null);
        }

        // Refresh drafts list
        await fetchDrafts();
      } else {
        showSnackbar('Failed to delete draft', 'error');
      }
    } catch (error) {
      console.error('❌ Error deleting draft:', error);
      showSnackbar(`Error deleting draft: ${error.message}`, 'error');
    }
  };

  // Open draft modal
  const handleOpenDraftModal = async () => {
    await fetchDrafts();
    setDraftModalOpen(true);
  };

  const handleClearAllDrafts = async () => {
    if (!drafts.length) return;
    const confirmed = window.confirm(
      `Delete all ${drafts.length} held draft bill(s)? This cannot be undone.`
    );
    if (!confirmed) return;

    setClearingAllDrafts(true);
    try {
      const response = await fetch('/api/draft-sales?all=true', { method: 'DELETE' });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        showSnackbar(data.error || 'Failed to clear drafts', 'error');
        return;
      }
      setCurrentDraftId(null);
      setDrafts([]);
      showSnackbar(`✅ Cleared ${data.count ?? 0} draft bill(s)`, 'success');
      await fetchDrafts();
    } catch (error) {
      console.error('❌ Error clearing all drafts:', error);
      showSnackbar(`Error clearing drafts: ${error.message}`, 'error');
    } finally {
      setClearingAllDrafts(false);
    }
  };

  // ======================== END DRAFT SALES FUNCTIONS ========================

  // Handle viewing a bill
  const handleViewBill = async (sale) => {
    console.log('📋 Viewing bill:', sale);

    try {
      // Fetch fresh data with all payment details
      const isReturn = sale.is_return || sale.bill_type === 'SALE_RETURN';
      const returnId = sale.return_id || (typeof sale.sale_id === 'string' ? parseInt(sale.sale_id.replace('SR-', '')) : sale.sale_id);
      const endpoint = isReturn ? `/api/sale-returns?id=${returnId}` : `/api/sales?id=${sale.sale_id}`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('Failed to fetch bill details');
      const saleData = await response.json();

      // Ensure mapped return fields align on details view
      const notesVal = saleData.notes || saleData.reference || sale.notes || sale.reference || '';
      const formattedData = isReturn ? {
        ...saleData,
        notes: notesVal,
        is_return: true,
        bill_type: 'SALE_RETURN',
        sale_id: `SR-${saleData.return_id}`,
        actual_sale_id: saleData.sale_id ?? sale.actual_sale_id ?? null,
        sale_details: (saleData.return_details || []).map(d => ({
          ...d,
          product: d.product,
          product_name: d.product?.pro_title,
          qnty: Number(d.qnty || d.return_quantity || 0),
          unit_rate: Number(d.unit_rate || 0),
          total_amount: Number(d.total_amount || d.return_amount || 0)
        }))
      } : {
        ...saleData,
        notes: notesVal
      };

      console.log('💰 Fresh data with payments:', formattedData);

      setSelectedBill(formattedData);
      setViewBillDialog(true);
    } catch (error) {
      console.error('Error fetching bill details:', error);
      // Fallback to using the data from the list if API call fails
      setSelectedBill({
        ...sale,
        notes: sale.notes || sale.reference || ''
      });
      setViewBillDialog(true);
    }
  };

  const handleViewOriginalSaleFromReturn = async (bill) => {
    const saleId = getLinkedOriginalSaleId(bill);
    if (!saleId) {
      showSnackbar('No linked original sale invoice', 'warning');
      return;
    }
    await handleViewBill({ sale_id: saleId, is_return: false, bill_type: 'BILL' });
  };

  // Handle viewing receipt (same as viewing bill)
  const handleViewReceipt = async (sale) => {
    console.log('📋 Viewing receipt:', sale);

    try {
      // Fetch fresh data with all payment details
      const isReturn = sale.is_return || sale.bill_type === 'SALE_RETURN';
      const returnId = sale.return_id || (typeof sale.sale_id === 'string' ? parseInt(sale.sale_id.replace('SR-', '')) : sale.sale_id);
      const endpoint = isReturn ? `/api/sale-returns?id=${returnId}` : `/api/sales?id=${sale.sale_id}`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error('Failed to fetch receipt details');
      const saleData = await response.json();

      // Ensure mapped return fields align on details view
      const notesVal = saleData.notes || saleData.reference || sale.notes || sale.reference || '';
      const formattedData = isReturn ? {
        ...saleData,
        notes: notesVal,
        is_return: true,
        bill_type: 'SALE_RETURN',
        sale_id: `SR-${saleData.return_id}`,
        actual_sale_id: saleData.sale_id ?? sale.actual_sale_id ?? null,
        sale_details: (saleData.return_details || []).map(d => ({
          ...d,
          product: d.product,
          product_name: d.product?.pro_title,
          qnty: Number(d.qnty || d.return_quantity || 0),
          unit_rate: Number(d.unit_rate || 0),
          total_amount: Number(d.total_amount || d.return_amount || 0)
        }))
      } : {
        ...saleData,
        notes: notesVal
      };

      console.log('💰 Fresh data with payments:', formattedData);

      setSelectedBill(formattedData);
      setViewBillDialog(true);
    } catch (error) {
      console.error('Error fetching receipt details:', error);
      // Fallback to using the data from the list if API call fails
      setSelectedBill({
        ...sale,
        notes: sale.notes || sale.reference || ''
      });
      setViewBillDialog(true);
    }
  };

  // Handle opening return dialog
  const handleOpenReturnDialog = async (sale) => {
    try {
      // Fetch full sale details with related data
      const response = await fetch(`/api/sales?id=${sale.sale_id}`);
      if (!response.ok) throw new Error('Failed to fetch sale details');
      const saleData = await response.json();
      const fullSale = Array.isArray(saleData) ? saleData[0] : saleData;

      setSelectedSaleForReturn(fullSale);

      // Populate return form with sale data
      setReturnFormData({
        sale_id: fullSale.sale_id,
        cus_id: fullSale.cus_id,
        total_amount: fullSale.total_amount?.toString() || '',
        discount: fullSale.discount?.toString() || '0',
        payment: fullSale.payment?.toString() || '0',
        payment_type: fullSale.payment_type || 'CASH',
        debit_account_id: fullSale.credit_account_id || '',
        credit_account_id: fullSale.debit_account_id || '',
        loader_id: fullSale.loader_id || '',
        shipping_amount: parseFloat(fullSale.shipping_amount || 0).toString(),
        labour_charges: parseFloat(fullSale.labour_charges || fullSale.labour || 0).toString(),
        bill_type: fullSale.bill_type || 'BILL',
        reason: '',
        reference: fullSale.reference || '',
        return_details: fullSale.sale_details ? fullSale.sale_details.map(detail => ({
          pro_id: detail.pro_id,
          store_id: detail.store_id || fullSale.store_id || null,
          qnty: detail.qnty,
          unit: detail.unit,
          unit_rate: detail.unit_rate?.toString() || '0',
          total_amount: detail.total_amount?.toString() || '0',
          discount: detail.discount?.toString() || '0'
        })) : []
      });

      // Set account search terms
      if (fullSale.credit_account) {
        setDebitAccountSearchTerm(fullSale.credit_account.cus_name);
      }
      if (fullSale.debit_account) {
        setCreditAccountSearchTerm(fullSale.debit_account.cus_name);
      }

      setReturnDialogOpen(true);
    } catch (error) {
      console.error('Error opening return dialog:', error);
      showSnackbar('Failed to load sale details', 'error');
    }
  };

  // Handle closing return dialog
  const handleCloseReturnDialog = () => {
    setReturnDialogOpen(false);
    setSelectedSaleForReturn(null);
    setReturnFormData({
      sale_id: '',
      cus_id: '',
      total_amount: '',
      discount: '',
      payment: '',
      payment_type: 'CASH',
      debit_account_id: '',
      credit_account_id: '',
      loader_id: '',
      shipping_amount: '',
      labour_charges: '',
      bill_type: 'BILL',
      reason: '',
      reference: '',
      return_details: []
    });
    setDebitAccountSearchTerm('');
    setCreditAccountSearchTerm('');
  };

  // Calculate return totals
  const calculateReturnTotal = () => {
    return returnFormData.return_details.reduce((sum, detail) =>
      sum + parseFloat(detail.total_amount || 0), 0
    );
  };

  const calculateReturnNetTotal = () => {
    const totalAmount = calculateReturnTotal();
    const discount = parseFloat(returnFormData.discount || 0);
    const shipping = parseFloat(returnFormData.shipping_amount || 0);
    const labour = parseFloat(returnFormData.labour_charges || 0);
    return totalAmount - shipping - labour - discount;
  };

  // Handle return form input changes
  const handleReturnInputChange = (e) => {
    const { name, value } = e.target;
    setReturnFormData(prev => ({ ...prev, [name]: value }));
  };

  // Remove return detail
  const removeReturnDetail = (index) => {
    setReturnFormData(prev => ({
      ...prev,
      return_details: prev.return_details.filter((_, i) => i !== index)
    }));
  };

  // Update return detail quantity
  const updateReturnDetailQty = (index, newQty) => {
    setReturnFormData(prev => {
      const updated = [...prev.return_details];
      updated[index] = {
        ...updated[index],
        qnty: parseInt(newQty) || 0,
        total_amount: (parseFloat(updated[index].unit_rate || 0) * parseInt(newQty || 0)).toFixed(0)
      };
      return { ...prev, return_details: updated };
    });
  };

  // Handle searching for an order to load
  const handleSearchOrder = async () => {
    const cleanedSearchTerm = orderSearchTerm.replace(/\D/g, ''); // Extract only digits
    if (!cleanedSearchTerm) {
      showSnackbar('Please enter a valid numeric Order Number or code (e.g. O-12 or 12)', 'warning');
      return;
    }

    try {
      setIsSearchingOrder(true);
      const response = await fetch(`/api/sales?id=${cleanedSearchTerm}`);

      if (!response.ok) {
        let errMsg = 'Failed to load order. Please check the Order Number.';
        try {
          const errData = await response.json();
          if (errData && errData.error) {
            errMsg = errData.error;
          }
        } catch (_) { }
        if (errMsg === 'Sale not found') {
          errMsg = 'Order does not exist. Please check the Order Number.';
        }
        showSnackbar(errMsg, 'error');
        return;
      }

      const orderData = await response.json();

      console.log('📦 ORDER LOADED FROM SEARCH:', orderData);
      console.log('🔍 ORDER DATA DETAILS:');
      console.log('  Sale ID:', orderData.sale_id);
      console.log('  Customer:', orderData.customer?.cus_name || 'N/A');
      console.log('  Total Amount:', orderData.total_amount);
      console.log('  Payment (Advance):', orderData.payment);
      console.log('  Discount:', orderData.discount);
      console.log('  Shipping Amount:', orderData.shipping_amount);
      console.log('  Labour Charges:', orderData.labour_charges || orderData.labour);
      console.log('  Store ID:', orderData.store_id);
      console.log('  Bill Type:', orderData.bill_type);
      console.log('  Payment Type:', orderData.payment_type);
      console.log('  Reference:', orderData.reference);
      console.log('  Order Details/Products:', orderData.sale_details);
      if (orderData.sale_details && Array.isArray(orderData.sale_details)) {
        console.log('  📦 Product Items Count:', orderData.sale_details.length);
        orderData.sale_details.forEach((item, idx) => {
          console.log(`    Item ${idx + 1}: ${item.product?.pro_title || 'Unknown'} - Qty: ${item.qnty}, Rate: ${item.unit_rate}, Amount: ${item.total_amount}`);
        });
      }

      if (orderData.bill_type !== 'ORDER') {
        showSnackbar('The found record is not an Order', 'warning');
        return;
      }

      // Populate form with order data

      // 1. Set Customer
      if (orderData.customer) {
        // Find full customer object from customers list if possible to ensure we have all data
        const fullCustomer = customers.find(c => c.cus_id === orderData.cus_id) || orderData.customer;
        setFormSelectedCustomer(fullCustomer);
      }

      // 2. Set Store (if applicable)
      if (orderData.store_id) {
        const store = stores.find(s => s.storeid === orderData.store_id);
        if (store) setFormSelectedStore(store);
      }

      // 3. Set Products
      if (orderData.sale_details && Array.isArray(orderData.sale_details)) {
        const mappedOrderProducts = orderData.sale_details.map((detail, index) => {
          const sNo = detail.serial_no || detail.vehicle_no || (detail.size ? detail.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) || (index + 1);
          const isTemp = Number(detail.is_tempered) === 1 || detail.is_tempered === true ? 1 : 0;
          const catalogProd = findCatalogProduct(products, detail.pro_id) || detail.product;
          const isGeneral =
            detail.pro_id === 3 ||
            catalogProd?.pro_title?.toLowerCase().includes('general product') ||
            /^(?:General:\s*|\[General:\s*)/i.test(String(detail.size || '').trim());
          const genMatch = String(detail.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
          let title = detail.product?.pro_title || detail.product?.pro_name || 'Unknown Product';
          if (isGeneral && genMatch) {
            title = genMatch[1].split(' - ')[0].trim() || title;
          }
          return {
            id: `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
            serial_no: sNo,
            pro_id: detail.pro_id,
            pro_title: title,
            is_general: isGeneral,
            is_tempered: isTemp,
            storeid: orderData.store_id,
            store_name: stores.find(s => s.storeid === orderData.store_id)?.store_name || 'Store',
            quantity: parseFloat(detail.qnty) || 0,
            rate: parseFloat(detail.unit_rate) || 0,
            amount: parseFloat(detail.total_amount) || 0,
            cost_price: getProductCostPrice(catalogProd, isTemp),
            stock: detail.product?.pro_stock_qnty || 0 // Note: This might need a fresh fetch for latest stock
          };
        });
        setProductTableData(mappedOrderProducts);
      }

      // 3b. Map Transport & Fitter options if present
      if (orderData.transport_details && Array.isArray(orderData.transport_details)) {
        setTransportOptions(orderData.transport_details.map((item, index) => {
          const account = transportAccounts.find(t => t.cus_id === item.account_id);
          return {
            id: Date.now() + index + 100,
            name: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
            amount: parseFloat(item.amount || 0) || 0,
            accountId: item.account_id,
            accountName: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account')
          };
        }));
      } else {
        setTransportOptions([]);
      }

      if (orderData.fitter_details && Array.isArray(orderData.fitter_details)) {
        setFitterOptions(orderData.fitter_details.map((item, index) => {
          const account = fitterAccounts.find(f => f.cus_id === item.account_id) || item.account;
          return {
            id: Date.now() + index + 200,
            accountId: item.account_id,
            accountName: account ? account.cus_name : 'Fitter Account',
            amount: parseFloat(item.amount) || 0,
            description: `Fitting Charges - ${account?.cus_name || 'Fitter'}`
          };
        }));
      } else {
        setFitterOptions([]);
      }

      // 4. Set Payment & Charges Data (Labour, Fitter, Discount, Delivery, Hardware)
      const alreadyPaid = parseFloat(orderData.advance_payment || orderData.payment || orderData.cash_payment || 0);
      const ordCharges = parseLoadedBillCharges(orderData);
      setPaymentData(prev => ({
        ...prev,
        advancePayment: alreadyPaid > 0 ? alreadyPaid : '', // Load already paid advance from order
        cash: '',
        bank: '',
        totalCashReceived: 0,
        discount: ordCharges.discount > 0 ? ordCharges.discount : '',
        notes: ordCharges.cleanedNotes ? `${ordCharges.cleanedNotes} (Ref Order #${orderData.sale_id})` : `Ref Order #${orderData.sale_id}`,
        deliveryCharges: ordCharges.deliveryCharges > 0 ? ordCharges.deliveryCharges : '',
        labour: ordCharges.labour > 0 ? ordCharges.labour : '',
        fittingCharges: ordCharges.fittingCharges > 0 ? ordCharges.fittingCharges : '',
        hardware: ordCharges.hardware > 0 ? ordCharges.hardware : '',
        cutterAmount: ordCharges.cutterAmount > 0 ? ordCharges.cutterAmount : '',
        dcNo: ordCharges.dcNo || prev.dcNo || '',
        isLoadedOrder: true, // Mark as loaded order
        sourceOrderId: orderData.sale_id
      }));

      setLoadedOrderId(orderData.sale_id);

      showSnackbar(`Order details loaded successfully!`, 'success');
      setOrderSearchTerm(''); // Clear search field

    } catch (error) {
      console.error('Error loading order:', error);
      showSnackbar('Failed to load order. Please check the Order Number.', 'error');
    } finally {
      setIsSearchingOrder(false);
    }
  };

  // Handle return submission
  const handleSubmitReturn = async () => {
    const authOk = await requireAuth();
    if (!authOk) return;
    try {
      // Validation
      if (!returnFormData.sale_id) {
        showSnackbar('Please select a sale to return', 'error');
        return;
      }

      if (returnFormData.return_details.length === 0) {
        showSnackbar('Please add at least one product to return', 'error');
        return;
      }

      if (!returnFormData.reason || !returnFormData.reason.trim()) {
        showSnackbar('Please enter a reason for the return', 'error');
        return;
      }

      const calculatedTotalAmount = calculateReturnTotal();

      const body = {
        ...returnFormData,
        total_amount: calculatedTotalAmount.toString(),
        updated_by: getCurrentUserId()
      };

      const response = await fetch('/api/sale-returns', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });

      if (response.ok) {
        showSnackbar('Sale return processed successfully', 'success');
        handleCloseReturnDialog();
        await fetchData({ mode: 'list', silent: true });
      } else {
        const errorData = await response.json();
        showSnackbar('Error: ' + (errorData.error || 'Failed to process return'), 'error');
      }
    } catch (error) {
      console.error('Error processing sale return:', error);
      showSnackbar('Error processing sale return', 'error');
    }
  };

  // Handle loading a sale for return (from main form)
  const handleLoadSaleForReturnMain = async (sale) => {
    try {
      setLoading(true);

      // Fetch full sale details
      const response = await fetch(`/api/sales?id=${sale.sale_id}`);
      if (!response.ok) throw new Error('Failed to fetch sale details');
      const fullSale = await response.json();

      let remainingByPro = new Map();
      try {
        const retRes = await fetch(`/api/sale-returns?returnableForSale=${fullSale.sale_id}`);
        if (retRes.ok) {
          const retData = await retRes.json();
          for (const line of retData.lines || []) {
            remainingByPro.set(line.pro_id, parseFloat(line.remaining_qty) || 0);
          }
        }
      } catch {
        /* use full sale qty */
      }

      console.log('📦 Loaded Sale for Return:', fullSale);
      console.log('🔍 SALE DETAILS FOR RETURN:');
      console.log('  Sale ID:', fullSale.sale_id);
      console.log('  Customer:', fullSale.customer?.cus_name || 'N/A');
      console.log('  Total Amount:', fullSale.total_amount);
      console.log('  Discount:', fullSale.discount, typeof fullSale.discount);
      console.log('  Labour Charges (labour_charges):', fullSale.labour_charges, typeof fullSale.labour_charges);
      console.log('  Labour Charges (labour):', fullSale.labour, typeof fullSale.labour);
      console.log('  Shipping/Delivery:', fullSale.shipping_amount, typeof fullSale.shipping_amount);
      console.log('  Payment:', fullSale.payment);
      console.log('  Products:', fullSale.sale_details);

      // Populate the return form data with sale details
      const labourValue = parseFloat(fullSale.labour_charges || fullSale.labour || 0);
      const discountValue = parseFloat(fullSale.discount || 0);
      const deliveryValue = parseFloat(fullSale.shipping_amount || 0);
      const advanceValue = parseFloat(fullSale.payment || 0);

      setReturnFormData({
        sale_id: fullSale.sale_id,
        cus_id: fullSale.cus_id,
        total_amount: fullSale.total_amount?.toString() || '',
        discount: fullSale.discount?.toString() || '0',
        payment: fullSale.payment?.toString() || '0',
        payment_type: fullSale.payment_type || 'CASH',
        debit_account_id: fullSale.credit_account_id || '',
        credit_account_id: fullSale.debit_account_id || '',
        loader_id: fullSale.loader_id || '',
        shipping_amount: deliveryValue.toString(),
        labour_charges: labourValue.toString(),
        bill_type: fullSale.bill_type || 'BILL',
        reason: '',
        reference: fullSale.reference || '',
        return_details: fullSale.sale_details ? fullSale.sale_details.map(detail => ({
          pro_id: detail.pro_id,
          qnty: detail.qnty,
          unit: detail.unit,
          unit_rate: detail.unit_rate?.toString() || '0',
          total_amount: detail.total_amount?.toString() || '0',
          discount: detail.discount?.toString() || '0'
        })) : []
      });

      console.log('💾 PAYMENT DATA BEING SET:');
      console.log('  Labour:', labourValue);
      console.log('  Discount:', discountValue);
      console.log('  Delivery:', deliveryValue);
      console.log('  Advance:', advanceValue);

      if (fullSale.transport_details && Array.isArray(fullSale.transport_details)) {
        const mappedTransport = fullSale.transport_details.map((item, index) => {
          const account = transportAccounts.find((t) => t.cus_id === item.account_id);
          return {
            id: Date.now() + index + 100,
            name: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
            amount: parseFloat(item.amount || 0),
            accountId: item.account_id,
            accountName: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
          };
        });
        setTransportOptions(mappedTransport);
      } else {
        setTransportOptions([]);
      }

      setPaymentData((prev) => ({
        ...prev,
        cash: '',
        bank: '',
        totalCashReceived: 0,
        advancePayment: 0,
        discount: 0,
        labour: labourValue > 0 ? labourValue : '',
        deliveryCharges: deliveryValue > 0 ? deliveryValue : '',
        fittingCharges: '',
        hardware: '',
        cutterAmount: '',
        dcNo: fullSale.dc_no || '',
        notes: `Return from Sale #${fullSale.sale_id}. Original Amount: ${fullSale.total_amount}`,
        isLoadedOrder: false,
      }));

      // Update product table with full sale item details (entered size, calc size, pcs, comments, addons, rates)
      if (fullSale.sale_details && Array.isArray(fullSale.sale_details)) {
        const remBucket = new Map(remainingByPro);
        const mappedProducts = getSaleDetailsForCart(fullSale.sale_details)
          .map((detail, index) => {
            const origQty = parseFloat(detail.qnty) || 0;
            let qty = origQty;
            if (remBucket.size > 0) {
              const rem = remBucket.get(detail.pro_id) ?? 0;
              const use = Math.min(qty, rem);
              remBucket.set(detail.pro_id, Math.max(0, rem - use));
              qty = use;
            }
            const prod = detail.product || products.find((p) => p.pro_id === detail.pro_id);
            const parsed = parseSizeDetails(detail.size, prod, formulas);
            const parsedAddons = parseAddonsFromSizeString(detail.size, allAddons);
            const addonsRate = parsedAddons.reduce(
              (s, a) => s + (parseFloat(a.sale_price ?? a.addon?.sale_price ?? 0) || 0),
              0
            );
            const unitRate = parseFloat(detail.unit_rate) || 0;
            const glassRate = addonsRate > 0 && unitRate >= addonsRate
              ? Number((unitRate - addonsRate).toFixed(2))
              : unitRate;
            const glassAmount = Number((qty * glassRate).toFixed(2));
            const addonsAmount = Number((qty * addonsRate).toFixed(2));
            const netAmount = qty === origQty && parseFloat(detail.total_amount) > 0
              ? parseFloat(detail.total_amount)
              : Number((qty * unitRate).toFixed(2));
            const sNo =
              detail.serial_no ||
              detail.vehicle_no ||
              (detail.size ? detail.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) ||
              (index + 1);
            const isGeneral =
              prod?.pro_id === 3 ||
              prod?.pro_title === 'General Product' ||
              /^(?:General:\s*|\[General:\s*)/i.test(String(detail.size || '').trim());
            const genMatch = String(detail.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
            let title = prod?.pro_title || prod?.pro_name || detail.pro_title || 'Unknown Product';
            if (isGeneral && genMatch) {
              title = genMatch[1].split(' - ')[0].trim() || title;
            }
            const detailStoreId = detail.store_id || fullSale.store_id;
            return {
              id: detail.sale_detail_id ? `ret_${detail.sale_detail_id}_${Date.now()}` : (Date.now() + index + Math.random()),
              serial_no: sNo,
              pro_id: detail.pro_id,
              pro_title: title,
              is_general: isGeneral,
              product: prod,
              storeid: detailStoreId,
              store_name: stores.find((s) => s.storeid === detailStoreId)?.store_name || 'Store',
              quantity: qty,
              unit: detail.unit || 'PCS',
              rate: glassRate,
              glass_rate: glassRate,
              effective_rate: unitRate,
              crate: glassRate,
              addons_rate: addonsRate,
              glass_amount: glassAmount,
              addons_amount: addonsAmount,
              amount: netAmount,
              selected_addons: parsedAddons,
              ...parsed,
              size: detail.size || '',
              formula: getProductFormula(prod, products, formulas),
              cost_price: getProductCostPrice(prod),
              stock: prod?.pro_stock_qnty || 0,
            };
          })
          .filter((row) => row.quantity > 0);
        setProductTableData(mappedProducts);
        console.log('📦 Products loaded for return:', mappedProducts);
      }

      // Set Customer
      if (fullSale.customer) {
        setFormSelectedCustomer(fullSale.customer);
      } else if (fullSale.cus_id) {
        const customer = customers.find(c => c.cus_id === fullSale.cus_id);
        if (customer) setFormSelectedCustomer(customer);
      }

      // Set Store
      if (fullSale.store_id) {
        const store = stores.find(s => s.storeid === fullSale.store_id);
        if (store) setFormSelectedStore(store);
      }

      // Keep the selected sale in the select field
      setSelectedSaleForReturnMain(fullSale);

      console.log('✅ FINAL VALUES BEING DISPLAYED:');
      console.log('  Labour:', labourValue, '(from labour_charges or labour)');
      console.log('  Discount:', discountValue);
      console.log('  Delivery:', deliveryValue);

      showSnackbar(`Sale #${fullSale.sale_id} loaded! Discount: ${discountValue}, Labour: ${labourValue}, Delivery: ${deliveryValue}`, 'success');
    } catch (error) {
      console.error('Error loading sale for return:', error);
      showSnackbar('Failed to load sale for return', 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadSaleReturnInvoiceOptions = useCallback(async (searchTerm = '') => {
    saleReturnInvoiceSearchRef.current?.abort();
    const ac = new AbortController();
    saleReturnInvoiceSearchRef.current = ac;
    setSaleInvoiceSearchLoading(true);
    try {
      const rows = await fetchSalesForReturnInvoicePicker({
        cusId: formSelectedCustomer?.cus_id,
        q: searchTerm,
        signal: ac.signal,
      });
      if (!ac.signal.aborted) setSaleSearchResults(rows);
    } catch (error) {
      if (error?.name === 'AbortError') return;
      console.error('Error searching sales for return:', error);
      if (!ac.signal.aborted) setSaleSearchResults([]);
    } finally {
      if (!ac.signal.aborted) setSaleInvoiceSearchLoading(false);
    }
  }, [formSelectedCustomer]);

  // Handle searching for sales in return form (API — sales list is not loaded on create view)
  const handleSaleSearch = (searchTerm) => {
    if (saleReturnSearchTimerRef.current) clearTimeout(saleReturnSearchTimerRef.current);
    saleReturnSearchTimerRef.current = setTimeout(() => {
      loadSaleReturnInvoiceOptions(searchTerm);
    }, 280);
  };

  // Handle adding customer category
  const handleAddCustomerCategory = async (e) => {
    e?.preventDefault();
    setIsAddingCustomerCategory(true);
    try {
      const response = await fetch('/api/customer-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customerCategoryFormData)
      });

      if (response.ok) {
        const newCategory = await response.json();
        setCustomerCategories(prev => [...prev, newCategory]);
        setShowCustomerCategoryPopup(false);
        setCustomerCategoryFormData({ cus_cat_title: '' });
        showSnackbar('Account category added successfully!', 'success');
      } else {
        showSnackbar('Failed to add account category', 'error');
      }
    } catch (error) {
      console.error('Error adding account category:', error);
      showSnackbar('Error adding account category', 'error');
    } finally {
      setIsAddingCustomerCategory(false);
    }
  };

  // Handle adding customer type
  const handleAddCustomerType = async (e) => {
    e?.preventDefault();
    setIsAddingCustomerType(true);
    try {
      const response = await fetch('/api/customer-types', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customerTypeFormData)
      });

      if (response.ok) {
        const newCustomerType = await response.json();
        setCustomerTypes(prev => [...prev, newCustomerType]);
        setShowCustomerTypePopup(false);
        setCustomerTypeFormData({ cus_type_title: '' });
        showSnackbar('Account type added successfully!', 'success');
      } else {
        const error = await response.json();
        showSnackbar(error.error || 'Failed to create account type', 'error');
      }
    } catch (error) {
      console.error('Error creating account type:', error);
      showSnackbar('Error creating account type', 'error');
    } finally {
      setIsAddingCustomerType(false);
    }
  };

  // Handle adding city
  const handleAddCity = async (e) => {
    e?.preventDefault();
    setIsAddingCity(true);
    try {
      const response = await fetch('/api/cities', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(cityFormData)
      });

      if (response.ok) {
        const newCity = await response.json();
        setCities(prev => [...prev, newCity]);
        setShowCityPopup(false);
        setCityFormData({ city_name: '' });
        showSnackbar('City added successfully!', 'success');
      } else {
        const error = await response.json();
        showSnackbar(error.error || 'Failed to create city', 'error');
      }
    } catch (error) {
      console.error('Error creating city:', error);
      showSnackbar('Error creating city', 'error');
    } finally {
      setIsAddingCity(false);
    }
  };

  // Handle closing bill view dialog
  const handleCloseBillDialog = () => {
    setViewBillDialog(false);
    setSelectedBill(null);
  };

  // Current bill data for printing (from create view)
  const [currentBillData, setCurrentBillData] = useState(null);
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const [activeReceiptCopy, setActiveReceiptCopy] = useState('OFFICE');

  const handlePrintCopy = async (copyType, fromDialog = true, targetBill = null) => {
    setActiveReceiptCopy(copyType);
    const activeBill = targetBill || currentBillData || selectedBill;
    if (activeBill && !currentBillData) {
      setCurrentBillData(activeBill);
    }
    setTimeout(() => {
      const receiptPreview = document.getElementById('receipt-preview') || document.getElementById('printable-invoice') || document.getElementById('printable-invoice-a4');
      const invoiceNo = activeBill?.sale_id || activeBill?.order_id || 'invoice';
      if (receiptPreview) {
        printReceiptReport({
          element: receiptPreview,
          title: `Commercial Invoice #${invoiceNo} (${copyType} COPY)`,
          isThermal: false,
        });
      } else {
        const mode = fromDialog && selectedBill && !currentBillData ? 'EXISTING' : 'A4';
        handlePrintBill(mode, fromDialog, activeBill);
      }
    }, 150);
  };

  const resolveBillForActions = async (bill) => {
    if (!bill) return null;
    const isReturn = bill.is_return || bill.bill_type === 'SALE_RETURN';
    const returnId = bill.return_id
      || (typeof bill.sale_id === 'string' && bill.sale_id.startsWith('SR-')
        ? parseInt(bill.sale_id.replace('SR-', ''), 10)
        : bill.sale_id);
    const endpoint = isReturn ? `/api/sale-returns?id=${returnId}` : `/api/sales?id=${bill.sale_id}`;
    const response = await fetch(endpoint);
    if (!response.ok) return bill;
    const data = await response.json();
    if (isReturn) {
      return {
        ...data,
        is_return: true,
        bill_type: 'SALE_RETURN',
        sale_id: `SR-${data.return_id}`,
        actual_sale_id: data.sale_id,
        sale_details: (data.return_details || []).map((d) => ({
          ...d,
          product: d.product,
          product_name: d.product?.pro_title,
          qnty: Number(d.qnty || d.return_quantity || 0),
          unit_rate: Number(d.unit_rate || 0),
          total_amount: Number(d.total_amount || d.return_amount || 0),
        })),
      };
    }
    return { ...data, notes: data.notes || data.reference || null };
  };

  // Handle print bill with mode (A4 or Thermal or Existing)
  const handlePrintBill = async (mode = 'A4', fromDialog = false, targetBill = null) => {
    try {
      const actualMode = typeof mode === 'string' ? mode : 'A4';
      const isThermal = actualMode === 'THERMAL';

      let activeBill = targetBill || currentBillData || selectedBill;
      if (targetBill && !fromDialog) {
        activeBill = await resolveBillForActions(targetBill);
      }
      if (activeBill) {
        setCurrentBillData(activeBill);
      }

      setTimeout(() => {
        let printableContainer = actualMode === 'EXISTING'
          ? document.getElementById('printable-invoice')
          : (isThermal
            ? document.getElementById('printable-invoice-thermal')
            : (document.getElementById('receipt-preview') || document.getElementById('printable-invoice-a4')));

        if (printableContainer) {
          printReceiptReport({
            element: printableContainer,
            title: isThermal ? `Thermal #${activeBill?.sale_id || ''}` : `Commercial Invoice #${activeBill?.sale_id || ''}`,
            isThermal,
          });
        } else {
          window.print();
        }
      }, 150);
    } catch (e) {
      console.error('Print error:', e);
      window.print();
    }
  };

  const filteredSales = sales;



  // Filter and sort sales
  const filteredAndSortedSales = sales
    .filter(sale => {
      const matchesSearch = sale.customer?.cus_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        sale.sale_id?.toString().includes(searchTerm.toLowerCase());
      const matchesCustomer = !selectedCustomer || sale.cus_id === selectedCustomer.cus_id;

      return matchesSearch && matchesCustomer;
    })
    .sort((a, b) => {
      let aValue, bValue;

      switch (sortBy) {
        case 'customer':
          aValue = a.customer?.cus_name || '';
          bValue = b.customer?.cus_name || '';
          break;
        case 'total_amount':
          aValue = parseFloat(a.total_amount || 0);
          bValue = parseFloat(b.total_amount || 0);
          break;
        default:
          aValue = a.created_at ? new Date(a.created_at).getTime() : 0;
          bValue = b.created_at ? new Date(b.created_at).getTime() : 0;
      }

      const modifier = sortOrder === 'asc' ? 1 : -1;

      if (aValue < bValue) return -1 * modifier;
      if (aValue > bValue) return 1 * modifier;
      return 0;
    });

  const [editingSale, setEditingSale] = useState(null);

  const handleEdit = async (sale) => {
    try {
      setLoading(true);
      const isReturn = Boolean(
        sale.is_return ||
        sale.bill_type === 'SALE_RETURN' ||
        (typeof sale.sale_id === 'string' && sale.sale_id.startsWith('SR-'))
      );
      const returnId = isReturn
        ? (sale.return_id || (typeof sale.sale_id === 'string' ? parseInt(sale.sale_id.replace('SR-', '')) : sale.sale_id))
        : null;

      let fullSale;
      if (isReturn) {
        const res = await fetch(`/api/sale-returns?id=${returnId}`);
        fullSale = res.ok ? await res.json() : sale;
      } else {
        const res = await fetch(`/api/sales?id=${sale.sale_id}`);
        fullSale = res.ok ? await res.json() : sale;
      }

      if (isReturn) {
        const mappedReturn = {
          ...fullSale,
          return_id: returnId || fullSale.return_id,
          sale_id: `SR-${returnId || fullSale.return_id}`,
          actual_sale_id: fullSale.sale_id,
          bill_type: 'SALE_RETURN',
          is_return: true,
        };
        setEditingSale(mappedReturn);

        // Customer
        const customer = customers.find(c => c.cus_id === fullSale.cus_id);
        setFormSelectedCustomer(customer || fullSale.customer || null);

        // Store
        const returnDetails = fullSale.return_details || fullSale.sale_details || [];
        const finalStoreId = fullSale.store_id || (returnDetails.length > 0 ? returnDetails[0].store_id : null);
        const store = stores.find(s => s.storeid === finalStoreId);
        setFormSelectedStore(store || (stores.length > 0 ? stores[0] : null));

        // Bill type
        setBillType('SALE_RETURN');

        // Product rows from return_details
        setProductTableData(returnDetails.map((detail, index) => {
          const detailStoreId = detail.store_id || finalStoreId;
          const matchingStore = stores.find(s => s.storeid === detailStoreId);
          const prod = detail.product || products.find((p) => p.pro_id === detail.pro_id);
          const parsed = parseSizeDetails(detail.size, prod, formulas);
          const parsedAddons = parseAddonsFromSizeString(detail.size, allAddons);
          const addonsRate = parsedAddons.reduce(
            (s, a) => s + (parseFloat(a.sale_price ?? a.addon?.sale_price ?? 0) || 0),
            0
          );
          const qnty = parseFloat(detail.qnty || detail.return_quantity || 0);
          const unitRate = parseFloat(detail.unit_rate || 0);
          const glassRate = addonsRate > 0 && unitRate >= addonsRate
            ? Number((unitRate - addonsRate).toFixed(2))
            : unitRate;
          const amt = parseFloat(detail.total_amount || detail.return_amount || (qnty * unitRate) || 0);
          const sNo =
            detail.serial_no ||
            detail.vehicle_no ||
            (detail.size ? detail.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) ||
            (index + 1);
          return {
            id: detail.return_detail_id || detail.sale_detail_id || (Date.now() + index),
            serial_no: sNo,
            pro_id: detail.pro_id,
            pro_title: prod?.pro_title || detail.pro_title || `Product #${detail.pro_id}`,
            product: prod,
            storeid: detailStoreId || '',
            store_name: matchingStore?.store_name || detail.store?.store_name || '',
            quantity: qnty,
            rate: glassRate,
            glass_rate: glassRate,
            effective_rate: unitRate,
            addons_rate: addonsRate,
            glass_amount: Number((qnty * glassRate).toFixed(2)),
            addons_amount: Number((qnty * addonsRate).toFixed(2)),
            amount: amt,
            selected_addons: parsedAddons,
            stock: prod?.pro_stock_qnty || 0,
            unit: detail.unit || 'PCS',
            crate: glassRate,
            ...parsed,
            size: detail.size || '',
            formula: getProductFormula(prod, products, formulas),
            cost_price: getProductCostPrice(prod)
          };
        }));

        setTransportOptions([]);
        setNewTransport({ amount: 0, accountId: '' });

        // Payment data
        const cashAmt = parseFloat(fullSale.cash_return || fullSale.cash_payment || 0);
        const bankAmt = parseFloat(fullSale.bank_return || fullSale.bank_payment || 0);
        const totalRefund = parseFloat(fullSale.payment || 0);
        const fullShippingAmt = parseFloat(fullSale.shipping_amount || 0);
        const labourAmt = parseFloat(fullSale.labour_charges || 0);

        setPaymentData(normalizePaymentData({
          cash: cashAmt > 0 ? cashAmt.toString() : (fullSale.payment_type === 'CASH' && totalRefund > 0 ? totalRefund.toString() : ''),
          bank: bankAmt > 0 ? bankAmt.toString() : (fullSale.payment_type !== 'CASH' && totalRefund > 0 ? totalRefund.toString() : ''),
          bankAccountId: fullSale.bank_account_id || fullSale.debit_account_id || '',
          totalCashReceived: totalRefund,
          advancePayment: 0,
          discount: fullSale.discount?.toString() || '',
          labour: labourAmt > 0 ? labourAmt.toString() : '',
          deliveryCharges: fullShippingAmt > 0 ? fullShippingAmt.toString() : '',
          notes: fullSale.reference || fullSale.reason || fullSale.notes || ''
        }));

        setCurrentView('create');
        return;
      }

      setEditingSale(fullSale);

      // Customer
      const customer = customers.find(c => c.cus_id === fullSale.cus_id);
      setFormSelectedCustomer(customer || fullSale.customer || null);

      // Store
      const finalStoreId = fullSale.store_id || (fullSale.sale_details && fullSale.sale_details.length > 0 ? fullSale.sale_details[0].store_id : null);
      const store = stores.find(s => s.storeid === finalStoreId);
      setFormSelectedStore(store || (stores.length > 0 ? stores[0] : null));

      // Bill type
      setBillType(fullSale.bill_type === 'SALE_RETURN' ? 'BILL' : (fullSale.bill_type || 'BILL'));
      const editIsDirectTempered = Number(fullSale.is_direct_tempered) === 1
        || /direct\s+tempered/i.test(String(fullSale.reference || ''));
      setBillPriceType(
        editIsDirectTempered
          ? 'Direct Tempered'
          : (fullSale.reference?.toLowerCase().includes('whole') ? 'Whole sale' : 'Retail')
      );
      if (editIsDirectTempered && fullSale.company_cus_id) {
        const matchedCompany = customers.find(c => Number(c.cus_id) === Number(fullSale.company_cus_id)) || null;
        setDirectTemperedCompany(matchedCompany);
      } else {
        setDirectTemperedCompany(null);
      }

      // Product rows
      setProductTableData(getSaleDetailsForCart(fullSale.sale_details || []).map((detail, index) => {
        const detailStoreId = detail.store_id || fullSale.store_id;
        const matchingStore = stores.find(s => s.storeid === detailStoreId);
        const isTemp = editIsDirectTempered || Number(detail.is_tempered) === 1 || detail.is_tempered === true ? 1 : 0;
        const catalogProd = findCatalogProduct(products, detail.pro_id) || detail.product;
        const isGeneral =
          detail.pro_id === 3 ||
          catalogProd?.pro_title?.toLowerCase().includes('general product') ||
          /^(?:General:\s*|\[General:\s*)/i.test(String(detail.size || '').trim());
        const genMatch = String(detail.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
        let title = detail.product?.pro_title || detail.pro_title || `Product #${detail.pro_id}`;
        if (isGeneral && genMatch) {
          title = genMatch[1].split(' - ')[0].trim() || title;
        }
        const resolvedCost = getProductCostPrice(catalogProd, isTemp);
        return {
          id: detail.sale_detail_id || `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
          serial_no: detail.serial_no || detail.vehicle_no || (detail.size ? detail.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) || (index + 1),
          pro_id: detail.pro_id,
          pro_title: title,
          is_general: isGeneral,
          is_tempered: isTemp,
          company_qnty: editIsDirectTempered
            ? (detail.company_qnty != null ? parseFloat(detail.company_qnty) : parseFloat(detail.qnty))
            : null,
          company_rate: editIsDirectTempered
            ? (detail.company_rate != null ? parseFloat(detail.company_rate) : resolvedCost)
            : null,
          storeid: detailStoreId || '',
          store_name: matchingStore?.store_name || detail.store?.store_name || '',
          quantity: parseFloat(detail.qnty),
          rate: parseFloat(detail.unit_rate),
          amount: parseFloat(detail.total_amount),
          stock: 0,
          unit: detail.unit || 'PCS',
          crate: parseFloat(detail.unit_rate),
          ...parseSizeDetails(detail.size),
          size: detail.size || '',
          cost_price: resolvedCost
        };
      }));

      // Map Transport Options
      let totalTransportAmount = 0;
      if (fullSale.transport_details && Array.isArray(fullSale.transport_details)) {
        const mappedTransport = fullSale.transport_details.map((item, index) => {
          const account = transportAccounts.find(t => t.cus_id === item.account_id);
          const itemAmt = parseFloat(item.amount || 0);
          totalTransportAmount += itemAmt;
          return {
            id: Date.now() + index + 100, // Offset ID to avoid collision
            name: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account'),
            amount: itemAmt,
            accountId: item.account_id,
            accountName: account ? account.cus_name : (item.account?.cus_name || 'Unknown Account')
          };
        });
        setTransportOptions(mappedTransport);

        // Pre-fill the newTransport state if we have at least one transport option
        if (mappedTransport.length > 0) {
          setNewTransport({
            accountId: mappedTransport[0].accountId,
            amount: mappedTransport[0].amount
          });
        } else {
          setNewTransport({ amount: 0, accountId: '' });
        }
      } else {
        setTransportOptions([]);
        setNewTransport({ amount: 0, accountId: '' });
      }

      // Map Fitter Options
      let totalFitterAmount = 0;
      if (fullSale.fitter_details && Array.isArray(fullSale.fitter_details)) {
        const mappedFitter = fullSale.fitter_details.map((item, index) => {
          const account = fitterAccounts.find(f => f.cus_id === item.account_id) || item.account;
          const itemAmt = parseFloat(item.amount || 0);
          totalFitterAmount += itemAmt;
          return {
            id: Date.now() + index + 200,
            accountId: item.account_id,
            accountName: account ? account.cus_name : 'Fitter Account',
            amount: itemAmt,
            description: `Fitting Charges - ${account?.cus_name || 'Fitter'}`
          };
        });
        setFitterOptions(mappedFitter);

        if (mappedFitter.length > 0) {
          setNewFitter({
            accountId: mappedFitter[0].accountId,
            accountName: mappedFitter[0].accountName,
            amount: mappedFitter[0].amount
          });
        } else {
          setNewFitter({ amount: '', accountId: '' });
        }
      } else {
        setFitterOptions([]);
        setNewFitter({ amount: '', accountId: '' });
      }

      // Payment data
      const cashAmt = parseFloat(fullSale.cash_payment || 0);
      const bankAmt = parseFloat(fullSale.bank_payment || 0);
      const fullShippingAmt = parseFloat(fullSale.shipping_amount || 0);
      const rawFittingAmt = parseFloat(fullSale.fitting_charges || fullSale.fitter_amount || totalFitterAmount || 0);
      const hwMatch = String(fullSale.reference || fullSale.notes || '').match(/\[Hardware:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
      const rawHardwareAmt = parseFloat(fullSale.hardware_amount || 0) || (hwMatch ? parseFloat(hwMatch[1]) : 0);

      setPaymentData(normalizePaymentData({
        cash: cashAmt > 0 ? cashAmt.toString() : '',
        bank: bankAmt > 0 ? bankAmt.toString() : '',
        bankAccountId: fullSale.debit_account_id || '',
        totalCashReceived: parseFloat(fullSale.payment || 0),
        advancePayment: parseFloat(fullSale.advance_payment || 0),
        discount: fullSale.discount?.toString() || '',
        labour: fullSale.labour_charges?.toString() || '',
        deliveryCharges: fullShippingAmt > 0 ? fullShippingAmt.toString() : '',
        fittingCharges: rawFittingAmt > 0 ? rawFittingAmt.toString() : '',
        hardware: rawHardwareAmt > 0 ? rawHardwareAmt.toString() : '',
        notes: fullSale.reference || ''
      }));

      setCurrentView('create');
    } catch (err) {
      showSnackbar('Failed to load sale for editing', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (saleId) => {
    if (!window.confirm('Are you sure you want to delete this sale? This action cannot be undone.')) {
      return;
    }

    try {
      setLoading(true);
      const response = await fetch(`/api/sales?id=${saleId}`, {
        method: 'DELETE',
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete sale');
      }

      // Remove from local state
      setSales(prevSales => prevSales.filter(sale => sale.sale_id !== saleId));
      setListTotal((n) => Math.max(0, n - 1));
      fetchSalesList(true);
      showSnackbar('Sale deleted successfully', 'success');
    } catch (error) {
      console.error('Error deleting sale:', error);
      showSnackbar(error.message || 'Failed to delete sale', 'error');
    } finally {
      setLoading(false);
    }
  };

  const clearFilters = () => {
    setSearchTerm('');
    setFilterItem('');
    setFilterQuantity('');
    setFilterNotes('');
    setSelectedCustomer(null);
    setFilterCustomer('');
    setFilterBillType('');
    setFilterStore('');
    setFilterPaymentType('');
    setFilterAmount('');
    setFilterMinAmount('');
    setFilterMaxAmount('');
    setFilterBalanceStatus('');
    setDateFrom('');
    setDateTo('');
    setSortBy('created_at');
    setSortOrder('desc');
    setListPage(1);
  };

  // Render Sales Create View
  const renderSalesCreateView = () => (
    <DashboardLayout>
      <Container maxWidth={false} sx={{ py: 1 }}>
        <Stack spacing={2} className="no-print">
          {(formRefLoading || (!dataLoadedRef.current.form && products.length === 0)) && (
            <LinearProgress sx={{ borderRadius: 1 }} />
          )}
          {/* Header */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <IconButton
                onClick={() => { setCurrentView('list'); setEditingSale(null); }}
                color="primary"
                sx={{
                  bgcolor: 'primary.main',
                  color: 'white',
                  borderRadius: 2,
                  '&:hover': {
                    bgcolor: 'primary.dark',
                    transform: 'scale(1.05)'
                  },
                  transition: 'all 0.2s ease-in-out'
                }}
              >
                <SearchIcon />
              </IconButton>
              <Box>
                <Typography variant="h5" component="h1" sx={{ fontWeight: 'bold', color: billType === 'SALE_RETURN' ? '#d32f2f' : editingSale ? '#1565c0' : 'text.primary' }}>
                  {editingSale ? `Edit Sale #${editingSale.bill_number || editingSale.sale_id}` : billType === 'SALE_RETURN' ? 'Return Sale' : 'Create New Sale'}
                </Typography>
                <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                  {editingSale ? 'Update sale details — ledger will be adjusted automatically' : billType === 'SALE_RETURN' ? 'Select an invoice to return items' : 'Select products and create sale order'}
                </Typography>
              </Box>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
              {/* Network Status Badge */}
              <Chip
                icon={isOnline ? <WifiIcon style={{ color: '#2e7d32' }} /> : <WifiOffIcon style={{ color: '#d32f2f' }} />}
                label={
                  isOnline
                    ? (offlineQueueCount > 0 ? `Online (${offlineQueueCount} Pending)` : 'Online')
                    : `Offline Mode (${offlineQueueCount} Pending)`
                }
                color={!isOnline || offlineQueueCount > 0 ? 'warning' : 'success'}
                variant={!isOnline || offlineQueueCount > 0 ? 'filled' : 'outlined'}
                size="small"
                sx={{ fontWeight: 'bold', px: 0.5 }}
              />

              {/* Sync Offline Queue Button */}
              {offlineQueueCount > 0 && (
                <Button
                  variant="contained"
                  size="small"
                  startIcon={isSyncingOffline ? <CircularProgress size={16} color="inherit" /> : <SyncIcon />}
                  onClick={triggerAutoSync}
                  disabled={isSyncingOffline || !isOnline}
                  sx={{
                    bgcolor: '#ed6c02',
                    color: 'white',
                    fontWeight: 'bold',
                    '&:hover': { bgcolor: '#e65100' }
                  }}
                  title="Upload pending offline bills to online server"
                >
                  {isSyncingOffline ? 'Syncing...' : `Sync Offline (${offlineQueueCount})`}
                </Button>
              )}
              <Button
                variant="outlined"
                startIcon={<ReceiptIcon />}
                onClick={() => setLoadQuotationDialogOpen(true)}
                sx={{
                  mr: 2,
                  borderColor: '#ed6c02',
                  color: '#ed6c02',
                  '&:hover': {
                    borderColor: '#e65100',
                    backgroundColor: '#fff3e0'
                  }
                }}
              >
                Load Quotation
              </Button>
              <Button
                variant="outlined"
                startIcon={<ListAltIcon />}
                onClick={openLoadOrderDialog}
                sx={{
                  mr: 2,
                  borderColor: '#1976d2',
                  color: '#1976d2',
                  '&:hover': {
                    borderColor: '#115293',
                    backgroundColor: '#e3f2fd'
                  }
                }}
              >
                Load Order
              </Button>
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={handleOpenCustomerPopup}
                sx={{
                  borderColor: '#6f42c1',
                  color: '#6f42c1',
                  '&:hover': {
                    borderColor: '#5a2d91',
                    backgroundColor: '#f8f5ff'
                  }
                }}
              >
                Create Customer
              </Button>
              <Button
                variant="outlined"
                startIcon={<PackageIcon />}
                onClick={() => setShowAddProductPopup(true)}
                sx={{
                  borderColor: 'info.main',
                  color: 'info.main',
                  '&:hover': { borderColor: 'info.dark', backgroundColor: 'info.light', color: 'info.dark' }
                }}
              >
                Add Product
              </Button>
              <Button
                variant="outlined"
                startIcon={<FolderIcon />}
                onClick={() => setShowAddProductCategoryPopup(true)}
                sx={{
                  borderColor: 'success.main',
                  color: 'success.main',
                  '&:hover': { borderColor: 'success.dark', backgroundColor: 'success.light', color: 'success.dark' }
                }}
              >
                Add Product Category
              </Button>
              <Button
                variant="outlined"
                startIcon={<FolderOpenIcon />}
                onClick={() => setShowAddProductSubCategoryPopup(true)}
                sx={{
                  borderColor: 'secondary.main',
                  color: 'secondary.main',
                  '&:hover': { borderColor: 'secondary.dark', backgroundColor: 'secondary.light', color: 'secondary.dark' }
                }}
              >
                Add Product Sub Category
              </Button>
            </Box>
          </Box>

          {/* Main Form */}
          <Card>
            <CardContent sx={{ p: 2 }}>
              {/* Transaction Type Banner */}
              <Box sx={{ mb: 3 }}>
                <Box sx={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  p: 2,
                  borderRadius: 2,
                  background: billType === 'SALE_RETURN'
                    ? 'linear-gradient(45deg, #c62828 30%, #ef5350 90%)' // Red for Return
                    : 'linear-gradient(45deg, #047857 30%, #10b981 90%)', // Green for Sale
                  boxShadow: '0 3px 5px 2px rgba(0,0,0,0.1)',
                  color: 'white',
                  transition: 'all 0.3s ease',
                }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Typography variant="h6" sx={{ fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 1 }}>
                      {billType === 'SALE_RETURN' ? 'Sale Return Entry' : 'New Sale Entry'}
                    </Typography>
                    <Box sx={{
                      bgcolor: 'rgba(255,255,255,0.2)',
                      borderRadius: 1,
                      px: 1,
                      py: 0.5,
                      display: 'flex',
                      alignItems: 'center',
                      gap: 1
                    }}>
                      {billType === 'SALE_RETURN' ? <TrendingDownIcon sx={{ color: 'white' }} /> : <ReceiptIcon sx={{ color: 'white' }} />}
                      <Typography variant="body2" sx={{ fontWeight: 'medium' }}>
                        {billType === 'SALE_RETURN' ? 'Return In' : 'Invoice Out'}
                      </Typography>
                    </Box>
                  </Box>

                  <Autocomplete
                    size="small"
                    options={['BILL', 'SALE_RETURN']}
                    value={billType ?? 'BILL'}
                    onChange={(e, newValue) => {
                      setBillType(newValue || 'BILL');
                      if (newValue !== 'SALE_RETURN') {
                        setSelectedSaleForReturnMain(null);
                      }
                    }}
                    autoSelect={true}
                    autoHighlight={true}
                    openOnFocus={true}
                    selectOnFocus={true}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        placeholder="Select Transaction Type"
                        variant="standard"
                        onFocus={(e) => e.target.select()}
                        sx={{
                          minWidth: 200,
                          '& .MuiInputBase-input': {
                            color: 'white',
                            fontWeight: 'bold',
                            fontSize: '1.1rem',
                            paddingRight: 2
                          },
                          '& .MuiInput-underline:before': { borderBottomColor: 'rgba(255,255,255,0.7)' },
                          '& .MuiInput-underline:after': { borderBottomColor: 'white' },
                          '& .MuiInput-underline:hover:not(.Mui-disabled):before': { borderBottomColor: 'white' }
                        }}
                      />
                    )}
                  />
                </Box>

              </Box>

              {/* Filter and Order Search Row */}
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2, mb: 3, p: 2, bgcolor: '#f5f5f5', borderRadius: 1 }}>

                {/* Left Side: Customer Type Dropdown Filter */}
                <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 1 }}>
                  <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'black', whiteSpace: 'nowrap' }}>
                    Customer Type:
                  </Typography>
                  <Autocomplete
                    size="small"
                    sx={{ minWidth: 450 }}
                    options={salePageCustomerTypeOptions}
                    getOptionLabel={(option) => option.cus_type_title || ''}
                    filterOptions={createUniversalFilter((o) => [o?.cus_type_title])}
                    value={selectedCustomerTypeFilter ?? null}
                    open={customerTypeFilterOpen}
                    onOpen={() => setCustomerTypeFilterOpen(true)}
                    onClose={() => setCustomerTypeFilterOpen(false)}
                    onChange={(event, newValue) => {
                      setSelectedCustomerTypeFilter(newValue ?? null);
                      setCustomerTypeFilterOpen(false);
                      if (newValue) {
                        const typeTitle = (newValue.cus_type_title || '').toLowerCase();
                        if (typeTitle.includes('walk')) {
                          const matchingCustomer = customers.find((c) =>
                            Number(c.cus_type) === Number(newValue.cus_type_id) ||
                            (c.customer_type?.cus_type_id != null && Number(c.customer_type.cus_type_id) === Number(newValue.cus_type_id)) ||
                            (c.cus_name || '').toLowerCase().includes('walk')
                          );
                          if (matchingCustomer) {
                            setFormSelectedCustomer(matchingCustomer);
                          }
                        }
                      }
                      setTimeout(() => {
                        const customerInput = document.getElementById('customer-search-dropdown-input');
                        if (customerInput) {
                          customerInput.focus();
                          if (typeof customerInput.select === 'function') customerInput.select();
                        }
                      }, 50);
                    }}
                    isOptionEqualToValue={(option, value) => option.cus_type_id === value?.cus_type_id}
                    autoSelect={true}
                    autoHighlight={true}
                    selectOnFocus={true}
                    slotProps={{
                      clearIndicator: { tabIndex: -1 },
                      popupIndicator: { tabIndex: -1 },
                      popper: {
                        placement: 'bottom-start',
                        modifiers: [
                          {
                            name: 'flip',
                            enabled: false,
                          },
                        ],
                      },
                    }}
                    onHighlightChange={(_, option) => {
                      if (option) customerTypeHighlightRef.current = option;
                    }}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
                        e.preventDefault();
                        e.stopPropagation();
                        setCustomerTypeFilterOpen(false);

                        let toSelect = customerTypeHighlightRef.current;
                        if (!toSelect) {
                          const idx = getHighlightedOptionIndex();
                          if (idx != null && salePageCustomerTypeOptions[idx]) {
                            toSelect = salePageCustomerTypeOptions[idx];
                          }
                        }
                        if (!toSelect && e.target.value) {
                          const searchVal = e.target.value.toLowerCase().trim();
                          toSelect = salePageCustomerTypeOptions.find(opt =>
                            (opt.cus_type_title || '').toLowerCase().includes(searchVal)
                          );
                        }

                        if (toSelect) {
                          setSelectedCustomerTypeFilter(toSelect);
                          const typeTitle = (toSelect.cus_type_title || '').toLowerCase();
                          if (typeTitle.includes('walk')) {
                            const matchingCustomer = customers.find((c) =>
                              Number(c.cus_type) === Number(toSelect.cus_type_id) ||
                              (c.customer_type?.cus_type_id != null && Number(c.customer_type.cus_type_id) === Number(toSelect.cus_type_id)) ||
                              (c.cus_name || '').toLowerCase().includes('walk')
                            );
                            if (matchingCustomer) {
                              setFormSelectedCustomer(matchingCustomer);
                            }
                          }
                        }

                        [0, 25, 75, 150].forEach((delay) => {
                          setTimeout(() => {
                            const customerInput = document.getElementById('customer-search-dropdown-input') ||
                              document.querySelector('input[placeholder*="Search by name"]');
                            if (customerInput) {
                              customerInput.focus();
                              if (typeof customerInput.select === 'function') {
                                try { customerInput.select(); } catch (err) { }
                              }
                            }
                          }, delay);
                        });
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        id="customer-type-filter-autocomplete-input"
                        placeholder="All Customer Types"
                        variant="outlined"
                        onKeyDown={(e) => {
                          if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
                            e.preventDefault();
                            e.stopPropagation();
                            setCustomerTypeFilterOpen(false);

                            let toSelect = customerTypeHighlightRef.current;
                            if (!toSelect && e.target.value) {
                              const searchVal = e.target.value.toLowerCase().trim();
                              toSelect = salePageCustomerTypeOptions.find(opt =>
                                (opt.cus_type_title || '').toLowerCase().includes(searchVal)
                              );
                            }

                            if (toSelect) {
                              setSelectedCustomerTypeFilter(toSelect);
                            }

                            [0, 25, 75, 150].forEach((delay) => {
                              setTimeout(() => {
                                const customerInput = document.getElementById('customer-search-dropdown-input') ||
                                  document.querySelector('input[placeholder*="Search by name"]');
                                if (customerInput) {
                                  customerInput.focus();
                                  if (typeof customerInput.select === 'function') {
                                    try { customerInput.select(); } catch (err) { }
                                  }
                                }
                              }, delay);
                            });
                          }
                        }}
                        sx={{
                          bgcolor: 'white',
                          borderRadius: '8px',
                          '& .MuiOutlinedInput-root': { borderRadius: '8px' },
                          '& .MuiInputBase-input': {
                            fontWeight: 'bold',
                            color: 'black'
                          }
                        }}
                      />
                    )}
                  />
                </Box>

                {/* Right Side: Load Order Components */}
                {billType !== 'SALE_RETURN' ? (
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'text.primary', whiteSpace: 'nowrap' }}>
                      Load Order:
                    </Typography>
                    <TextField
                      size="small"
                      placeholder="Enter Order Number (e.g. 123)"
                      value={orderSearchTerm}
                      onChange={(e) => setOrderSearchTerm(e.target.value)}
                      onFocus={(e) => e.target.select()}
                      sx={{ width: 250, bgcolor: 'white' }}
                      InputProps={{
                        endAdornment: (
                          <SearchIcon color="action" fontSize="small" />
                        ),
                      }}
                      onKeyPress={(e) => {
                        if (e.key === 'Enter') {
                          handleSearchOrder();
                        }
                      }}
                    />
                    <Button
                      variant="contained"
                      size="small"
                      onClick={handleSearchOrder}
                      disabled={isSearchingOrder || !orderSearchTerm}
                      sx={{ bgcolor: '#1976d2', color: 'white', '&:hover': { bgcolor: '#1565c0' } }}
                    >
                      {isSearchingOrder ? <CircularProgress size={20} color="inherit" /> : 'Load'}
                    </Button>
                  </Box>
                ) : <Box />}
              </Box>

              {/* First Row - Customer, Date, Reference */}
              <Box sx={billType === 'SALE_RETURN' ? SALE_ENTRY_ROW1_RETURN_SX : SALE_ENTRY_ROW1_SX}>
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75, gap: 1, minHeight: 22, flexWrap: 'wrap' }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography sx={{ ...SALE_ENTRY_LABEL_SX, mb: 0 }}>
                        CUSTOMER
                      </Typography>
                      <Button
                        size="small"
                        variant="text"
                        startIcon={<AddIcon sx={{ fontSize: 13 }} />}
                        onClick={() => handleOpenCustomerPopup('customer')}
                        sx={{ p: 0, minWidth: 'auto', fontSize: '0.72rem', fontWeight: 700, color: '#1A55E3', textTransform: 'none' }}
                      >
                        Add Customer
                      </Button>
                      <Button
                        size="small"
                        variant="text"
                        component="a"
                        href="/dashboard/customers"
                        target="_blank"
                        rel="noopener noreferrer"
                        sx={{ p: 0, minWidth: 'auto', fontSize: '0.7rem', fontWeight: 600, color: '#64748b', textTransform: 'none', '&:hover': { color: '#1A55E3' } }}
                      >
                        Customers Page ↗
                      </Button>
                    </Box>
                    {formSelectedCustomer && (
                      <Stack direction="row" spacing={1} alignItems="center">
                        <Typography
                          component="span"
                          sx={{
                            bgcolor: '#bbf7d0',
                            color: '#14532d',
                            border: '1px solid #22c55e',
                            px: 2,
                            py: 0.75,
                            borderRadius: 1.5,
                            fontSize: '0.95rem',
                            fontWeight: 900,
                            lineHeight: 1.3,
                            letterSpacing: '0.02em',
                            display: 'inline-block',
                            boxShadow: '0 1px 2px rgba(22, 163, 74, 0.15)',
                          }}
                        >
                          Balance:{' '}
                          <Box component="span" sx={{ fontSize: '1.05rem', fontWeight: 900 }}>
                            {parseFloat(formSelectedCustomer.cus_balance || 0).toLocaleString('en-PK', { maximumFractionDigits: 0 })}
                          </Box>
                        </Typography>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<ListAltIcon />}
                          onClick={handleOpenLedger}
                          sx={{
                            py: 0.5,
                            fontSize: '0.75rem',
                            color: 'secondary.main',
                            borderColor: 'secondary.main',
                            '&:hover': {
                              borderColor: 'secondary.dark',
                              bgcolor: 'secondary.light',
                              color: 'white'
                            }
                          }}
                        >
                          View Ledger
                        </Button>
                        <Button
                          size="small"
                          variant="outlined"
                          startIcon={<EditIcon />}
                          onClick={handleOpenEditCustomer}
                          sx={{
                            py: 0.5,
                            fontSize: '0.75rem',
                            color: 'warning.main',
                            borderColor: 'warning.main',
                            '&:hover': {
                              borderColor: 'warning.dark',
                              bgcolor: 'warning.light',
                              color: 'white'
                            }
                          }}
                        >
                          Edit
                        </Button>
                      </Stack>
                    )}
                  </Box>
                  <Autocomplete
                    fullWidth
                    size="small"
                    sx={{
                      width: '100%',
                      minWidth: 0,
                      '& .MuiAutocomplete-popupIndicator': { color: 'white' },
                      '& .MuiAutocomplete-clearIndicator': { color: 'white' }
                    }}
                    onKeyDown={(e) => {
                      commitDropdownOnTab(
                        e,
                        customerHighlightRef.current || formSelectedCustomer,
                        (val) => {
                          setFormSelectedCustomer(val);
                          if (val) {
                            const typeTitle = (val.cus_type_title || val.customer_type?.cus_type_title || String(val.cus_type || '')).toLowerCase();
                            if (typeTitle.includes('wholesale')) {
                              handleBillPriceTypeChange('Whole sale');
                            }
                          }
                          if (billType === 'SALE_RETURN') {
                            setSaleSearchResults([]);
                            setSelectedSaleForReturnMain(null);
                          }
                        },
                        () => {
                          if (billType === 'SALE_RETURN') {
                            return document.querySelector('input[placeholder*="Search Sale ID"]');
                          }
                          return document.getElementById('product-select-dropdown-input')
                            || document.querySelector('input[placeholder*="Select product"]');
                        }
                      );
                    }}
                    onHighlightChange={(_, option) => {
                      if (option) customerHighlightRef.current = option;
                    }}
                    options={customers.filter(customer => {
                      if (!isCustomerAccount(customer, customerCategories)) return false;
                      if (selectedCustomerTypeFilter) {
                        return matchesCustomerType(customer, selectedCustomerTypeFilter);
                      }
                      return true;
                    })}
                    getOptionLabel={(option) => option.cus_name || ''}
                    slots={{ listbox: SaleCustomerDropdownListbox }}
                    slotProps={{
                      popper: {
                        sx: {
                          ...SALE_DROPDOWN_POPPER_SX,
                          minWidth: 740,
                        },
                        modifiers: [{ name: 'flip', enabled: false }],
                      },
                      paper: {
                        sx: { width: 740, maxWidth: '92vw', mt: 0.5 },
                      },
                    }}
                    filterOptions={filterSaleCustomers}
                    value={formSelectedCustomer ?? null}
                    onChange={(event, newValue) => {
                      setFormSelectedCustomer(newValue ?? null);
                      if (newValue) {
                        const typeTitle = (newValue.cus_type_title || newValue.customer_type?.cus_type_title || String(newValue.cus_type || '')).toLowerCase();
                        if (typeTitle.includes('wholesale')) {
                          handleBillPriceTypeChange('Whole sale');
                        }
                      }
                      if (billType === 'SALE_RETURN') {
                        setSaleSearchResults([]);
                        setSelectedSaleForReturnMain(null);
                      }
                    }}
                    isOptionEqualToValue={(option, value) => option.cus_id === value?.cus_id}
                    autoSelect={true}
                    autoHighlight={true}
                    openOnFocus={true}
                    selectOnFocus={true}
                    renderOption={(props, option, { index }) => {
                      const { key, ownerState, ...optionProps } = props;
                      return (
                        <li key={option.cus_id ?? key} {...optionProps} style={{ ...saleDropdownRowStyle(SALE_CUSTOMER_DROPDOWN_GRID), ...optionProps.style }}>
                          <span style={{ ...saleDropdownCellStyle, justifyContent: 'center', color: '#64748b', fontSize: 12, fontWeight: 700 }}>
                            {index + 1}
                          </span>
                          <span
                            title={option.cus_name || ''}
                            style={{
                              ...saleDropdownCellStyle,
                              fontWeight: 700,
                              color: '#111827',
                              whiteSpace: 'normal',
                              overflow: 'visible',
                              textOverflow: 'unset',
                              lineHeight: 1.25,
                            }}
                          >
                            {option.cus_name || ''}
                          </span>
                          <span title={option.cus_phone_no || ''} style={{ ...saleDropdownCellStyle, fontVariantNumeric: 'tabular-nums' }}>
                            {option.cus_phone_no || ''}
                          </span>
                          <span title={option.cus_address || ''} style={saleDropdownCellStyle}>
                            {option.cus_address || ''}
                          </span>
                          <span
                            title={`Balance: Rs. ${parseFloat(option.cus_balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                            style={{
                              ...saleDropdownCellStyle,
                              borderRight: 'none',
                              fontWeight: 700,
                              fontVariantNumeric: 'tabular-nums',
                              color: parseFloat(option.cus_balance || 0) < 0 ? '#b91c1c' : parseFloat(option.cus_balance || 0) > 0 ? '#15803d' : '#475569',
                              justifyContent: 'flex-end',
                              paddingRight: 10,
                            }}
                          >
                            Rs. {parseFloat(option.cus_balance || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </li>
                      );
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        id="customer-search-dropdown-input"
                        fullWidth
                        placeholder="Search by name, phone, address, city, reference"
                        onFocus={(e) => e.target.select()}
                        sx={{
                          bgcolor: '#2e7d32',
                          width: '100%',
                          minWidth: 0,
                          borderRadius: 1,
                          '& .MuiOutlinedInput-root': {
                            height: 40,
                            fontSize: '0.95rem',
                            color: 'white !important',
                            WebkitTextFillColor: 'white !important',
                            '& fieldset': {
                              borderColor: '#1b5e20',
                              borderWidth: '2px'
                            },
                            '&:hover fieldset': {
                              borderColor: '#1b5e20'
                            },
                            '&.Mui-focused fieldset': {
                              borderColor: '#1b5e20'
                            }
                          },
                          '& .MuiInputBase-input': {
                            fontWeight: 'bold',
                            color: 'white !important',
                            WebkitTextFillColor: 'white !important',
                            '&::placeholder': {
                              color: 'rgba(255, 255, 255, 0.7) !important',
                              WebkitTextFillColor: 'rgba(255, 255, 255, 0.7) !important',
                              opacity: 1
                            }
                          }
                        }}
                      />
                    )}
                  />
                </Box>

                {/* Return Invoice Selection (Only for Sale Return) */}
                {billType === 'SALE_RETURN' && (
                  <Box sx={SALE_ENTRY_CELL_SX}>
                    <Typography sx={SALE_ENTRY_LABEL_SX}>
                      SELECT INVOICE
                    </Typography>
                    <Autocomplete
                      open={saleSearchOpen}
                      onOpen={() => {
                        setSaleSearchOpen(true);
                        loadSaleReturnInvoiceOptions('');
                      }}
                      onClose={() => setSaleSearchOpen(false)}
                      options={saleSearchResults}
                      getOptionLabel={(option) => {
                        // Helper to find customer name
                        const cName = option.customer?.cus_name || (customers.find(c => c.cus_id === option.cus_id)?.cus_name) || 'Unknown';
                        return `#${option.sale_id} - ${cName} - ${option.reference || 'No Ref'} (${parseFloat(option.total_amount).toFixed(0)})`;
                      }}
                      value={selectedSaleForReturnMain ?? null}
                      onChange={(event, newValue) => {
                        if (newValue) handleLoadSaleForReturnMain(newValue);
                      }}
                      autoSelect={true}
                      autoHighlight={true}
                      openOnFocus={true}
                      selectOnFocus={true}
                      onInputChange={(event, inputValue, reason) => {
                        if (reason === 'reset') return;
                        handleSaleSearch(inputValue);
                      }}
                      loading={saleInvoiceSearchLoading}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          size="small"
                          placeholder="Search Sale ID..."
                          onFocus={(e) => e.target.select()}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && selectedSaleForReturnMain) {
                              e.preventDefault();
                              const productInput = document.querySelector('input[placeholder*="Select product"]');
                              if (productInput) productInput.focus();
                            }
                          }}
                          sx={{ ...SALE_ENTRY_CONTROL_SX }}
                          InputProps={{
                            ...params.InputProps,
                            endAdornment: (
                              <>
                                {saleInvoiceSearchLoading ? <CircularProgress color="inherit" size={18} /> : null}
                                {params.InputProps.endAdornment}
                              </>
                            ),
                          }}
                        />
                      )}
                      noOptionsText={saleInvoiceSearchLoading ? 'Loading sales…' : 'No sales found'}
                    />
                  </Box>
                )}


                {/* BILL TYPE (Retail / Whole sale / Direct Tempered) */}
                {billType !== 'SALE_RETURN' && (
                  <Box sx={SALE_ENTRY_CELL_SX}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75, minHeight: 22 }}>
                      <Typography sx={{ ...SALE_ENTRY_LABEL_SX, mb: 0 }}>
                        BILL TYPE
                      </Typography>
                      <Chip
                        size="small"
                        label={
                          isDirectTemperedMode
                            ? 'No Stock Effect'
                            : billPriceType === 'Whole sale'
                              ? 'Wholesale Rate'
                              : 'Retail Rate'
                        }
                        sx={{
                          height: 20,
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          bgcolor: isDirectTemperedMode ? '#f3e8ff' : billPriceType === 'Whole sale' ? '#fef3c7' : '#e0f2fe',
                          color: isDirectTemperedMode ? '#6b21a8' : billPriceType === 'Whole sale' ? '#92400e' : '#0369a1',
                          border: isDirectTemperedMode ? '1px solid #c084fc' : billPriceType === 'Whole sale' ? '1px solid #fcd34d' : '1px solid #bae6fd',
                        }}
                      />
                    </Box>
                    <FormControl fullWidth size="small">
                      <Select
                        value={billPriceType}
                        onChange={(e) => handleBillPriceTypeChange(e.target.value)}
                        sx={{
                          ...SALE_ENTRY_CONTROL_SX,
                          height: 40,
                          bgcolor: isDirectTemperedMode ? '#faf5ff' : '#ffffff',
                          fontWeight: 800,
                          color: isDirectTemperedMode ? '#7c3aed' : billPriceType === 'Whole sale' ? '#b45309' : '#1d4ed8',
                          '& .MuiSelect-select': {
                            py: '8px !important',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 1,
                          },
                        }}
                      >
                        <MenuItem value="Retail" sx={{ fontWeight: 700, fontSize: '0.875rem', py: 1 }}>
                          🛍️ Retail
                        </MenuItem>
                        <MenuItem value="Whole sale" sx={{ fontWeight: 700, fontSize: '0.875rem', py: 1 }}>
                          📦 Whole sale
                        </MenuItem>
                        <MenuItem value="Direct Tempered" sx={{ fontWeight: 700, fontSize: '0.875rem', py: 1, color: '#7c3aed' }}>
                          🔥 Direct Tempered
                        </MenuItem>
                      </Select>
                    </FormControl>
                  </Box>
                )}

                {/* TEMPERING COMPANY / SUPPLIER (Direct Tempered only) */}
                {billType !== 'SALE_RETURN' && isDirectTemperedMode && (
                  <Box sx={SALE_ENTRY_CELL_SX}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75, minHeight: 22 }}>
                      <Typography sx={{ ...SALE_ENTRY_LABEL_SX, mb: 0, color: '#6b21a8', fontWeight: 800 }}>
                        TEMPERING COMPANY *
                      </Typography>
                      {directTemperedCompany && (
                        <Chip
                          size="small"
                          label={`Bal: ${parseFloat(directTemperedCompany.cus_balance || 0).toLocaleString()}`}
                          sx={{
                            height: 20,
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            bgcolor: '#f3e8ff',
                            color: '#6b21a8',
                            border: '1px solid #c084fc',
                          }}
                        />
                      )}
                    </Box>
                    <Autocomplete
                      size="small"
                      options={directTemperedSupplierOptions}
                      value={directTemperedCompany}
                      onChange={(_, val) => setDirectTemperedCompany(val)}
                      getOptionLabel={(opt) => opt?.cus_name || ''}
                      isOptionEqualToValue={(opt, val) => Number(opt?.cus_id) === Number(val?.cus_id)}
                      renderOption={(props, option) => (
                        <Box component="li" {...props} key={option.cus_id} sx={{ display: 'flex', justifyContent: 'space-between', width: '100%', gap: 1 }}>
                          <Box>
                            <Typography sx={{ fontSize: '0.84rem', fontWeight: 700 }}>{option.cus_name}</Typography>
                            {option.customer_category?.cus_cat_title && (
                              <Typography sx={{ fontSize: '0.68rem', color: '#64748b' }}>
                                {option.customer_category.cus_cat_title}
                              </Typography>
                            )}
                          </Box>
                          <Typography sx={{ fontSize: '0.78rem', fontWeight: 700, color: '#6b21a8', ml: 'auto' }}>
                            {parseFloat(option.cus_balance || 0).toLocaleString()}
                          </Typography>
                        </Box>
                      )}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          placeholder="Select Tempering Company / Supplier..."
                          sx={{
                            ...SALE_ENTRY_CONTROL_SX,
                            '& .MuiOutlinedInput-root': {
                              height: 40,
                              bgcolor: '#faf5ff',
                              '& fieldset': { borderColor: '#a855f7', borderWidth: '1.5px' },
                              '&:hover fieldset': { borderColor: '#7c3aed' },
                            },
                          }}
                        />
                      )}
                    />
                  </Box>
                )}

                {/* Cutter Selection */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 0.75, minHeight: 22 }}>
                    <Typography sx={{ ...SALE_ENTRY_LABEL_SX, mb: 0 }}>
                      CUTTER
                    </Typography>
                    <Button
                      size="small"
                      variant="text"
                      startIcon={<CutterIcon sx={{ fontSize: 13 }} />}
                      onClick={() => setCutterModalOpen(true)}
                      sx={{ p: 0, minWidth: 'auto', fontSize: '0.72rem', fontWeight: 700, color: '#16a34a', textTransform: 'none' }}
                    >
                      + Manage
                    </Button>
                  </Box>
                  <FormControl fullWidth size="small">
                    <Select
                      value={selectedCutterId || ''}
                      onChange={(e) => {
                        const cId = e.target.value;
                        setSelectedCutterId(cId);
                        const c = cutters.find(x => x.cutter_id === cId);
                        setSelectedCutter(c || null);
                      }}
                      displayEmpty
                      sx={{
                        ...SALE_ENTRY_CONTROL_SX,
                        height: 40,
                        bgcolor: '#ffffff',
                        fontWeight: 700,
                        '& .MuiSelect-select': {
                          py: '8px !important',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 1,
                        },
                      }}
                    >
                      <MenuItem value="" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                        <em>None / Default</em>
                      </MenuItem>
                      {cutters.map((cutter) => (
                        <MenuItem key={cutter.cutter_id} value={cutter.cutter_id} sx={{ fontWeight: 600 }}>
                          ✂️ {cutter.cutter_name} {cutter.cutter_phone ? `(${cutter.cutter_phone})` : ''}
                        </MenuItem>
                      ))}
                    </Select>
                  </FormControl>
                </Box>

                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    DATE
                  </Typography>
                  <DateFilterInput
                    fullWidth
                    size="small"
                    value={saleEntryDate}
                    onChange={(val) => setSaleEntryDate(val)}
                    sx={SALE_ENTRY_CONTROL_SX}
                  />
                </Box>
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    REFERENCE
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    sx={SALE_ENTRY_CONTROL_SX}
                    value={paymentData.notes || ''}
                    onChange={(e) => setPaymentData(prev => ({ ...prev, notes: e.target.value }))}
                    onFocus={(e) => e.target.select()}
                  />
                </Box>
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    DC NUMBER
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="e.g. DC-101"
                    sx={SALE_ENTRY_CONTROL_SX}
                    value={paymentData.dcNo || ''}
                    onChange={(e) => setPaymentData(prev => ({ ...prev, dcNo: e.target.value }))}
                    onFocus={(e) => e.target.select()}
                  />
                </Box>
              </Box>


              {/* Product Selection & Glass Dimension Row */}
              <Box sx={isDirectTemperedMode ? SALE_ENTRY_ROW2_DT_SX : SALE_ENTRY_ROW2_SX}>
                {/* SELECT PRODUCT */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, overflow: 'hidden' }}>
                      <Typography sx={SALE_ENTRY_LABEL_SX}>
                        SELECT PRODUCT
                      </Typography>
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.25, flexWrap: 'wrap' }}>
                      <Button
                        size="small"
                        variant="text"
                        startIcon={<AddIcon sx={{ fontSize: 13 }} />}
                        onClick={() => setShowAddProductPopup(true)}
                        sx={{ p: 0, minWidth: 'auto', fontSize: '0.72rem', fontWeight: 700, color: '#1A55E3', textTransform: 'none' }}
                      >
                        Add Product
                      </Button>
                    </Box>
                  </Box>
                  <Autocomplete
                    size="small"
                    fullWidth
                    sx={{ width: '100%', minWidth: 0 }}
                    options={products || []}
                    getOptionLabel={(option) => option.pro_title || ''}
                    getOptionKey={(option) => option.pro_id}
                    filterOptions={filterSaleProducts}
                    slotProps={{
                      listbox: {
                        sx: {
                          height: 240,
                          maxHeight: 240,
                          overflowY: 'auto',
                          overscrollBehavior: 'contain',
                          py: 0,
                          '& .MuiAutocomplete-option': {
                            minHeight: 36,
                            height: 36,
                            py: 0,
                            alignItems: 'center',
                          },
                        },
                      },
                      paper: {
                        sx: { width: '100%', minWidth: 280, mt: 0.5 },
                      },
                      popper: {
                        modifiers: [
                          { name: 'flip', enabled: false },
                        ],
                      },
                    }}
                    renderOption={(props, option) => {
                      const { key, ...optionProps } = props;
                      return (
                        <li key={option.pro_id ?? key} {...optionProps} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                          <Typography noWrap sx={{ fontWeight: 500, flex: 1, minWidth: 0 }}>
                            {option.pro_title}
                          </Typography>
                          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
                            {visibleCrates.includes(option.pro_id) && (
                              <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                                {getProductCostPrice(option, false) > 0 ? `Simple: PKR ${fmtRateQty(getProductCostPrice(option, false))}` : 'Simple: N/A'}
                                {parseFloat(option.pro_temp_cost_price || 0) > 0 ? ` | Temp: PKR ${fmtRateQty(option.pro_temp_cost_price)}` : ''}
                              </Typography>
                            )}
                            <IconButton
                              size="small"
                              tabIndex={-1}
                              onMouseDown={(e) => { e.stopPropagation(); e.preventDefault(); }}
                              onClick={(e) => { e.stopPropagation(); e.preventDefault(); toggleVisibleCrate(option.pro_id); }}
                              aria-label={visibleCrates.includes(option.pro_id) ? 'Hide purchase rate' : 'Show purchase rate'}
                            >
                              <VisibilityIcon fontSize="small" />
                            </IconButton>
                          </Box>
                        </li>
                      );
                    }}
                    value={formSelectedProduct ?? null}
                    onChange={(event, newValue) => {
                      handleProductSelect(newValue);
                    }}
                    isOptionEqualToValue={(option, value) => option.pro_id === value?.pro_id}
                    autoHighlight={true}
                    autoSelect={true}
                    openOnFocus={true}
                    selectOnFocus={true}
                    onHighlightChange={(_, option) => {
                      if (option) productHighlightRef.current = option;
                    }}
                    renderInput={(params) => {
                      const prevKeyDown = params.inputProps?.onKeyDown;
                      return (
                        <TextField
                          {...params}
                          id="product-select-dropdown-input"
                          placeholder={products.length === 0 ? "No products available" : "Select product"}
                          onFocus={(e) => e.target.select()}
                          inputProps={{
                            ...params.inputProps,
                            onKeyDown: (e) => {
                              if (!e.shiftKey && (e.key === 'Tab' || e.key === 'Enter')) {
                                const inputValue = e.currentTarget.value || '';
                                const filtered = filterSaleProducts(products || [], { inputValue });
                                const idx = getFocusedAutocompleteOption();
                                const pick = productHighlightRef.current
                                  || (idx != null ? filtered[idx] : null)
                                  || filtered[0]
                                  || formSelectedProduct;
                                if (pick) {
                                  commitDropdownOnTab(
                                    e,
                                    pick,
                                    (val) => handleProductSelect(val),
                                    () => document.querySelector('#sale-width-input') || document.querySelector('#sale-qty-input')
                                  );
                                  return;
                                }
                              }
                              prevKeyDown?.(e);
                            },
                          }}
                          sx={{ ...SALE_ENTRY_CONTROL_SX, '& .MuiInputBase-input': { fontWeight: formSelectedProduct ? 'bold' : 'normal' } }}
                        />
                      );
                    }}
                    disabled={products.length === 0}
                  />
                </Box>

                {/* TEMPERED CHECKBOX (1 = Tempered stock, 0 = Simple/Non-Tempered stock) */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={{ ...SALE_ENTRY_LABEL_SX, justifyContent: 'center' }}>
                    TEMP
                  </Typography>
                  <Tooltip title="Check for Tempered glass (deducts Tempered stock). Unchecked = Simple / Non-Tempered glass.">
                    <Box
                      onClick={() => setProductFormData(prev => {
                        const nextTemp = !prev.is_tempered;
                        return {
                          ...prev,
                          is_tempered: nextTemp,
                          cost_price: formSelectedProduct ? getProductCostPrice(formSelectedProduct, nextTemp) : prev.cost_price,
                        };
                      })}
                      sx={{
                        height: 40,
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: '4px',
                        border: productFormData.is_tempered ? '1.5px solid #0284c7' : '1px solid rgba(0, 0, 0, 0.23)',
                        bgcolor: productFormData.is_tempered ? '#e0f2fe' : '#fff',
                        cursor: 'pointer',
                        userSelect: 'none',
                        px: 0.5,
                        transition: 'all 0.15s',
                        '&:hover': { borderColor: '#0284c7' },
                      }}
                    >
                      <Checkbox
                        id="sale-tempered-checkbox"
                        size="small"
                        checked={Boolean(productFormData.is_tempered)}
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => {
                          const nextTemp = e.target.checked;
                          setProductFormData(prev => ({
                            ...prev,
                            is_tempered: nextTemp,
                            cost_price: formSelectedProduct ? getProductCostPrice(formSelectedProduct, nextTemp) : prev.cost_price,
                          }));
                        }}
                        sx={{ p: 0.25, color: '#64748b', '&.Mui-checked': { color: '#0284c7' } }}
                      />
                    </Box>
                  </Tooltip>
                </Box>

                {/* WIDTH (IN) */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    WIDTH (IN) {productFormData.calc_width ? `→ ${productFormData.calc_width}"` : ''}
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="sale-width-input"
                    placeholder="Width"
                    value={productFormData.width_in ?? ''}
                    onChange={(e) => handleDimensionChange('width_in', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any', min: 0 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        const hInput = document.getElementById('sale-height-input');
                        if (hInput) hInput.focus();
                      }
                    }}
                    sx={SALE_ENTRY_CONTROL_SX}
                  />
                </Box>

                {/* HEIGHT (IN) */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    HEIGHT (IN) {productFormData.calc_height ? `→ ${productFormData.calc_height}"` : ''}
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="sale-height-input"
                    placeholder="Height"
                    value={productFormData.height_in ?? ''}
                    onChange={(e) => handleDimensionChange('height_in', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any', min: 0 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        const pInput = document.getElementById('sale-pieces-input');
                        if (pInput) pInput.focus();
                      }
                    }}
                    sx={SALE_ENTRY_CONTROL_SX}
                  />
                </Box>

                {/* PCS */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    PCS
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="sale-pieces-input"
                    placeholder="Pcs"
                    value={productFormData.pieces ?? 1}
                    onChange={(e) => handleDimensionChange('pieces', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 1, min: 1 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        const rInput = document.getElementById('sale-rate-input');
                        if (rInput) rInput.focus();
                      }
                    }}
                    sx={SALE_ENTRY_CONTROL_SX}
                  />
                </Box>

                {/* QTY (SQ FT) */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    QTY (SQ FT)
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="sale-qty-input"
                    value={paymentInputValue(productFormData.quantity)}
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (productFormData.rate > 0) {
                          handleAddProductToTable();
                        } else {
                          const rateInput = document.getElementById('sale-rate-input');
                          if (rateInput) rateInput.focus();
                        }
                      } else if (e.key === 'Tab') {
                        e.preventDefault();
                        const rateInput = document.getElementById('sale-rate-input');
                        if (rateInput) rateInput.focus();
                      }
                    }}
                    sx={{
                      ...SALE_ENTRY_CONTROL_SX,
                      '& .MuiInputBase-input': {
                        fontWeight: 'bold',
                        color: '#000000',
                        WebkitTextFillColor: '#000000 !important'
                      },
                      '& .MuiInputBase-input::placeholder': {
                        color: '#000000',
                        WebkitTextFillColor: '#000000 !important',
                        fontWeight: 'bold',
                        opacity: 1
                      }
                    }}
                  />
                </Box>

                {/* DIRECT TEMPERED: C Size (Company Returned Sq Ft) & C Rate (Company Cost Rate) */}
                {isDirectTemperedMode && (
                  <>
                    <Box sx={SALE_ENTRY_CELL_SX}>
                      <Typography sx={{ ...SALE_ENTRY_LABEL_SX, color: '#6b21a8', fontWeight: 800, whiteSpace: 'nowrap' }}>
                        C Size
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        id="sale-company-qty-input"
                        placeholder={productFormData.quantity ? String(productFormData.quantity) : 'C Size'}
                        value={productFormData.company_qnty ?? ''}
                        onChange={(e) => setProductFormData((prev) => ({ ...prev, company_qnty: e.target.value }))}
                        onFocus={(e) => e.target.select()}
                        inputProps={{ step: 'any', min: 0 }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const compRateEl = document.getElementById('sale-company-rate-input');
                            if (compRateEl) compRateEl.focus();
                          }
                        }}
                        sx={{
                          ...SALE_ENTRY_CONTROL_SX,
                          '& .MuiOutlinedInput-root': {
                            bgcolor: '#faf5ff',
                            '& fieldset': { borderColor: '#a855f7' },
                          },
                          '& .MuiInputBase-input': { fontWeight: 800, color: '#581c87', px: '6px !important', textAlign: 'center', fontSize: '0.84rem' },
                        }}
                      />
                    </Box>

                    <Box sx={SALE_ENTRY_CELL_SX}>
                      <Typography sx={{ ...SALE_ENTRY_LABEL_SX, color: '#6b21a8', fontWeight: 800, whiteSpace: 'nowrap' }}>
                        C Rate
                      </Typography>
                      <TextField
                        fullWidth
                        size="small"
                        type="number"
                        id="sale-company-rate-input"
                        placeholder="C Rate"
                        value={productFormData.company_rate ?? ''}
                        onChange={(e) => setProductFormData((prev) => ({ ...prev, company_rate: e.target.value }))}
                        onFocus={(e) => e.target.select()}
                        inputProps={{ step: 'any', min: 0 }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            const rateInput = document.getElementById('sale-rate-input');
                            if (rateInput) rateInput.focus();
                          }
                        }}
                        sx={{
                          ...SALE_ENTRY_CONTROL_SX,
                          '& .MuiOutlinedInput-root': {
                            bgcolor: '#faf5ff',
                            '& fieldset': { borderColor: '#a855f7' },
                          },
                          '& .MuiInputBase-input': { fontWeight: 800, color: '#581c87', px: '6px !important', textAlign: 'center', fontSize: '0.84rem' },
                        }}
                      />
                    </Box>
                  </>
                )}

                {/* SALE RATE */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5, flexWrap: 'wrap', gap: 0.5 }}>
                    <Typography sx={SALE_ENTRY_LABEL_SX}>
                      SALE RATE
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                      {lastRateStatus === 'loading' ? (
                        <Chip
                          size="small"
                          label="Checking..."
                          sx={{
                            fontSize: '0.65rem',
                            fontWeight: 700,
                            height: 20,
                            bgcolor: '#f1f5f9',
                            color: '#64748b',
                            border: '1px solid #cbd5e1'
                          }}
                        />
                      ) : lastRateStatus === 'found' && lastChargedRate != null ? (
                        <Tooltip
                          title={
                            lastChargedInfo?.bill_number
                              ? `Last charged: PKR ${lastChargedRate} on ${lastChargedInfo.bill_type || 'Bill'} #${lastChargedInfo.bill_number}${lastChargedInfo.date ? ` (${new Date(lastChargedInfo.date).toLocaleDateString()})` : ''}. Click to re-apply.`
                              : `Last charged rate: PKR ${lastChargedRate}. Click to re-apply.`
                          }
                          arrow
                        >
                          <Chip
                            size="small"
                            label={`Last: ${lastChargedRate}`}
                            onClick={() => {
                              handleRateChange(lastChargedRate);
                              showSnackbar(`Applied last charged rate: PKR ${lastChargedRate}`, 'success');
                            }}
                            sx={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              height: 20,
                              cursor: 'pointer',
                              bgcolor: '#ecfdf5',
                              color: '#047857',
                              border: '1px solid #10b981',
                              boxShadow: '0 1px 2px rgba(16,185,129,0.2)',
                              '&:hover': { bgcolor: '#d1fae5', borderColor: '#059669' }
                            }}
                          />
                        </Tooltip>
                      ) : lastRateStatus === 'not_found' ? (
                        <Tooltip title="No previous purchase found for this customer and product. Standard catalog rate is used." arrow>
                          <Chip
                            size="small"
                            label="Not Found"
                            sx={{
                              fontSize: '0.68rem',
                              fontWeight: 800,
                              height: 20,
                              bgcolor: '#fef2f2',
                              color: '#dc2626',
                              border: '1px solid #ef4444',
                              boxShadow: '0 1px 2px rgba(239,68,68,0.15)'
                            }}
                          />
                        </Tooltip>
                      ) : (
                        <Tooltip title="Press Ctrl+L or select product to check last rate" arrow>
                          <Typography
                            onClick={() => {
                              fetchAndApplyLastRate({
                                cusId: formSelectedCustomer?.cus_id,
                                proId: formSelectedProduct?.pro_id,
                                proTitle: formSelectedProduct?.pro_title,
                                onApply: (rate) => handleRateChange(rate)
                              });
                            }}
                            sx={{
                              fontSize: '0.65rem',
                              fontWeight: 700,
                              color: '#64748b',
                              bgcolor: '#f1f5f9',
                              px: 0.6,
                              py: 0.1,
                              borderRadius: '4px',
                              cursor: formSelectedProduct ? 'pointer' : 'default',
                              '&:hover': formSelectedProduct ? { bgcolor: '#e2e8f0', color: '#1e293b' } : {}
                            }}
                          >
                            Ctrl+L
                          </Typography>
                        </Tooltip>
                      )}
                      <Tooltip
                        title={
                          formSelectedProduct
                            ? `Standard ${billPriceType === 'Whole sale' ? 'wholesale' : 'retail'} catalog rate: PKR ${getProductCatalogRate()}. Click to reset.`
                            : `Pricing type: ${billPriceType === 'Whole sale' ? 'Wholesale' : 'Retail'}`
                        }
                        arrow
                      >
                        <Typography
                          onClick={() => {
                            if (formSelectedProduct) {
                              const catRate = getProductCatalogRate();
                              handleRateChange(catRate);
                              showSnackbar(`Reset to standard ${billPriceType === 'Whole sale' ? 'wholesale' : 'retail'} rate: PKR ${catRate}`, 'info');
                            }
                          }}
                          sx={{
                            fontSize: '0.68rem',
                            fontWeight: 800,
                            color: billPriceType === 'Whole sale' ? '#b45309' : '#1d4ed8',
                            bgcolor: billPriceType === 'Whole sale' ? '#fef3c7' : '#e0f2fe',
                            px: 0.6,
                            py: 0.1,
                            borderRadius: '4px',
                            cursor: formSelectedProduct ? 'pointer' : 'default',
                            border: '1px solid',
                            borderColor: billPriceType === 'Whole sale' ? '#fde68a' : '#bfdbfe',
                            '&:hover': formSelectedProduct ? { bgcolor: billPriceType === 'Whole sale' ? '#fde68a' : '#dbeafe' } : {}
                          }}
                        >
                          {billPriceType === 'Whole sale' ? 'Wholesale' : 'Retail'}
                        </Typography>
                      </Tooltip>
                    </Box>
                  </Box>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    value={paymentInputValue(productFormData.rate)}
                    onChange={(e) => handleRateChange(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any' }}
                    id="sale-rate-input"
                    title="Press Ctrl+L to fetch last rate charged to this customer"
                    error={Boolean(
                      formSelectedProduct &&
                      parseFloat(productFormData.rate || 0) > 0 &&
                      getProductCostPrice(formSelectedProduct, productFormData.is_tempered) > 0 &&
                      parseFloat(productFormData.rate || 0) < getProductCostPrice(formSelectedProduct, productFormData.is_tempered)
                    )}
                    helperText={
                      formSelectedProduct &&
                      parseFloat(productFormData.rate || 0) > 0 &&
                      getProductCostPrice(formSelectedProduct, productFormData.is_tempered) > 0 &&
                      parseFloat(productFormData.rate || 0) < getProductCostPrice(formSelectedProduct, productFormData.is_tempered)
                        ? `⚠️ Below ${productFormData.is_tempered ? 'Temp' : 'Simple'} cost (${fmtRateQty(getProductCostPrice(formSelectedProduct, productFormData.is_tempered))})`
                        : undefined
                    }
                    onKeyDown={(e) => {
                      if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L' || e.code === 'KeyL')) {
                        e.preventDefault();
                        fetchAndApplyLastRate({
                          cusId: formSelectedCustomer?.cus_id,
                          proId: formSelectedProduct?.pro_id,
                          proTitle: formSelectedProduct?.pro_title,
                          onApply: (rate) => handleRateChange(rate)
                        });
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddProductToTable();
                      } else if (e.key === 'Tab') {
                        e.preventDefault();
                        const addBtn = document.getElementById('add-product-btn');
                        if (addBtn) addBtn.focus();
                      }
                    }}
                    sx={{
                      ...SALE_ENTRY_CONTROL_SX,
                      '& .MuiInputBase-input': {
                        fontWeight: 'bold',
                        color: '#000000',
                        WebkitTextFillColor: '#000000 !important'
                      },
                      '& .MuiInputBase-input::placeholder': {
                        color: '#000000',
                        WebkitTextFillColor: '#000000 !important',
                        fontWeight: 'bold',
                        opacity: 1
                      }
                    }}
                  />
                </Box>

                {/* GLASS TOTAL */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={{ ...SALE_ENTRY_LABEL_SX, color: '#166534', fontWeight: 800 }}>
                    GLASS TOTAL
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    value={(() => {
                      const { liveQty, liveGlassTotal } = getLiveRowTotals();
                      return liveGlassTotal > 0 ? liveGlassTotal : (liveQty > 0 ? '0' : '');
                    })()}
                    placeholder="0"
                    sx={{
                      ...SALE_ENTRY_CONTROL_SX,
                      '& .MuiInputBase-root': {
                        height: 40,
                        bgcolor: '#f0fdf4',
                        border: '1.5px solid #86efac',
                        borderRadius: 1,
                      },
                      '& .MuiInputBase-input': {
                        fontWeight: 800,
                        textAlign: 'right',
                        color: '#166534 !important',
                        WebkitTextFillColor: '#166534 !important',
                      },
                    }}
                    disabled
                  />
                </Box>

                {/* AD ON'S TOTAL */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={{ ...SALE_ENTRY_LABEL_SX, color: '#065f46', fontWeight: 800 }}>
                    AD ON&apos;S TOTAL
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    value={(() => {
                      const { liveQty, liveAddonsTotal, liveAddonsRate } = getLiveRowTotals();
                      return liveAddonsTotal > 0 ? liveAddonsTotal : (liveQty > 0 && liveAddonsRate > 0 ? '0' : '');
                    })()}
                    placeholder="0"
                    sx={{
                      ...SALE_ENTRY_CONTROL_SX,
                      '& .MuiInputBase-root': {
                        height: 40,
                        bgcolor: '#ecfdf5',
                        border: '1.5px solid #a7f3d0',
                        borderRadius: 1,
                      },
                      '& .MuiInputBase-input': {
                        fontWeight: 800,
                        textAlign: 'right',
                        color: '#065f46 !important',
                        WebkitTextFillColor: '#065f46 !important',
                      },
                    }}
                    disabled
                  />
                </Box>

                {/* NET TOTAL */}
                <Box sx={SALE_ENTRY_CELL_SX}>
                  <Typography sx={{ ...SALE_ENTRY_LABEL_SX, color: '#0f172a', fontWeight: 900 }}>
                    NET TOTAL
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    value={(() => {
                      const { liveNetTotal } = getLiveRowTotals();
                      return liveNetTotal > 0 ? liveNetTotal : (productFormData.amount || '');
                    })()}
                    placeholder="0"
                    sx={{
                      ...SALE_ENTRY_CONTROL_SX,
                      '& .MuiInputBase-root': {
                        height: 40,
                        bgcolor: '#f8fafc',
                        border: '1.5px solid #0f172a',
                        borderRadius: 1,
                      },
                      '& .MuiInputBase-input': {
                        fontWeight: 900,
                        fontSize: '0.95rem',
                        textAlign: 'right',
                        color: '#0f172a !important',
                        WebkitTextFillColor: '#0f172a !important',
                      },
                    }}
                    disabled
                  />
                </Box>

                {/* ADD BUTTON */}
                <Box sx={{ minWidth: 0, width: '100%', display: 'flex', alignItems: 'end' }}>
                  <Button
                    variant="contained"
                    id="add-product-btn"
                    onClick={handleAddProductToTable}
                    fullWidth
                    sx={{
                      bgcolor: '#6f42c1',
                      color: 'white',
                      borderRadius: 1,
                      minWidth: 40,
                      width: 44,
                      height: 40,
                      p: 0,
                      '&:hover': { bgcolor: '#5a2d91' }
                    }}
                  >
                    +
                  </Button>
                </Box>
              </Box>

              {/* Row: Particular Comments & Associated Ad On's */}
              <Box
                sx={{
                  display: 'flex',
                  flexDirection: { xs: 'column', md: 'row' },
                  gap: 2,
                  alignItems: 'stretch',
                  mb: 2,
                  bgcolor: '#f8fafc',
                  p: 1.5,
                  borderRadius: 1,
                  border: '1px solid #e2e8f0'
                }}
              >
                {/* Comments / Cutting Details */}
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={SALE_ENTRY_LABEL_SX}>
                    COMMENTS / CUTTING DETAILS
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Enter remarks/comments for this particular (e.g. Corner Polish, Beveling 1 inch, Front Window)..."
                    value={productFormData.comments || ''}
                    onChange={(e) => setProductFormData(prev => ({ ...prev, comments: e.target.value }))}
                    onFocus={(e) => e.target.select()}
                    sx={SALE_ENTRY_CONTROL_SX}
                  />
                </Box>

                {/* Associated Ad On's */}
                <Box sx={{ flex: 1.3, minWidth: 0 }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                    <Typography sx={SALE_ENTRY_LABEL_SX}>
                      ASSOCIATED AD ON&apos;S {formSelectedProduct ? `(${formSelectedProduct.pro_title})` : ''}
                    </Typography>
                    {productFormData.selected_addons?.length > 0 && (
                      <Typography sx={{ fontSize: '0.75rem', fontWeight: 800, color: '#059669' }}>
                        +{productFormData.selected_addons.reduce((sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0), 0)} PKR/sqft
                      </Typography>
                    )}
                  </Box>
                  <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center', minHeight: 38 }}>
                    {availableAddonsForProduct.length === 0 && (productFormData.selected_addons || []).length === 0 ? (
                      <Typography variant="caption" sx={{ color: 'text.secondary', fontStyle: 'italic', py: 0.5 }}>
                        {formSelectedProduct ? 'No associated ad-ons linked to this product' : 'Select a product to view and select ad-ons'}
                      </Typography>
                    ) : (
                      <>
                        {availableAddonsForProduct.map((addon) => {
                          const addonId = addon.id || addon.addon_id;
                          const isSelected = (productFormData.selected_addons || []).some(a => (a.id || a.addon_id) === addonId);
                          const sel = (productFormData.selected_addons || []).find(a => (a.id || a.addon_id) === addonId);
                          const price = sel?.sale_price !== undefined ? sel.sale_price : parseFloat(addon.sale_price ?? addon.addon?.sale_price ?? 0);

                          if (isSelected) {
                            return (
                              <Box
                                key={addonId}
                                sx={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  bgcolor: '#10b981',
                                  color: '#ffffff',
                                  borderRadius: '16px',
                                  pl: 1,
                                  pr: 0.5,
                                  py: 0.2,
                                  gap: 0.5,
                                  border: '1px solid #059669',
                                  boxShadow: '0 2px 4px rgba(16,185,129,0.3)',
                                }}
                              >
                                <Typography
                                  sx={{
                                    fontWeight: 700,
                                    fontSize: '0.75rem',
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                  }}
                                  onClick={() => toggleProductAddon(addon)}
                                  title="Click to remove"
                                >
                                  ✓ {addon.name || addon.addon?.name}
                                </Typography>
                                <Box sx={{ display: 'inline-flex', alignItems: 'center', bgcolor: '#ffffff', borderRadius: '10px', px: 0.5, py: 0.1 }}>
                                  <Typography sx={{ fontSize: '0.62rem', fontWeight: 800, color: '#047857', mr: 0.25 }}>PKR</Typography>
                                  <input
                                    type="number"
                                    value={price}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => updateProductFormAddonPrice(addonId, e.target.value)}
                                    style={{
                                      width: '45px',
                                      border: 'none',
                                      outline: 'none',
                                      fontSize: '0.75rem',
                                      fontWeight: 800,
                                      textAlign: 'center',
                                      color: '#065f46',
                                      backgroundColor: 'transparent',
                                    }}
                                  />
                                </Box>
                                <IconButton
                                  size="small"
                                  onClick={() => toggleProductAddon(addon)}
                                  sx={{ p: 0.2, color: 'white', '&:hover': { bgcolor: 'rgba(0,0,0,0.1)' } }}
                                  title="Remove"
                                >
                                  <CloseIcon sx={{ fontSize: 13 }} />
                                </IconButton>
                              </Box>
                            );
                          }

                          return (
                            <Chip
                              key={addonId}
                              size="small"
                              clickable
                              onClick={() => toggleProductAddon(addon)}
                              label={`+ ${addon.name || addon.addon?.name} (PKR ${price})`}
                              sx={{
                                fontWeight: 700,
                                fontSize: '0.75rem',
                                cursor: 'pointer',
                                bgcolor: '#ffffff',
                                color: '#334155',
                                border: '1px solid #cbd5e1',
                                '&:hover': {
                                  bgcolor: '#f1f5f9',
                                }
                              }}
                            />
                          );
                        })}

                        {/* Additional custom selected addons not in availableAddonsForProduct */}
                        {(productFormData.selected_addons || [])
                          .filter(a => !availableAddonsForProduct.some(av => (av.id || av.addon_id) === (a.id || a.addon_id)))
                          .map(addon => {
                            const addonId = addon.id || addon.addon_id;
                            const price = addon.sale_price !== undefined ? addon.sale_price : parseFloat(addon.addon?.sale_price || 0);
                            return (
                              <Box
                                key={addonId}
                                sx={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  bgcolor: '#10b981',
                                  color: '#ffffff',
                                  borderRadius: '16px',
                                  pl: 1,
                                  pr: 0.5,
                                  py: 0.2,
                                  gap: 0.5,
                                  border: '1px solid #059669',
                                  boxShadow: '0 2px 4px rgba(16,185,129,0.3)',
                                }}
                              >
                                <Typography
                                  sx={{
                                    fontWeight: 700,
                                    fontSize: '0.75rem',
                                    cursor: 'pointer',
                                    userSelect: 'none',
                                  }}
                                  onClick={() => toggleProductAddon(addon)}
                                  title="Click to remove"
                                >
                                  ✓ {addon.name || addon.addon?.name}
                                </Typography>
                                <Box sx={{ display: 'inline-flex', alignItems: 'center', bgcolor: '#ffffff', borderRadius: '10px', px: 0.5, py: 0.1 }}>
                                  <Typography sx={{ fontSize: '0.62rem', fontWeight: 800, color: '#047857', mr: 0.25 }}>PKR</Typography>
                                  <input
                                    type="number"
                                    value={price}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => updateProductFormAddonPrice(addonId, e.target.value)}
                                    style={{
                                      width: '45px',
                                      border: 'none',
                                      outline: 'none',
                                      fontSize: '0.75rem',
                                      fontWeight: 800,
                                      textAlign: 'center',
                                      color: '#065f46',
                                      backgroundColor: 'transparent',
                                    }}
                                  />
                                </Box>
                                <IconButton
                                  size="small"
                                  onClick={() => toggleProductAddon(addon)}
                                  sx={{ p: 0.2, color: 'white', '&:hover': { bgcolor: 'rgba(0,0,0,0.1)' } }}
                                  title="Remove"
                                >
                                  <CloseIcon sx={{ fontSize: 13 }} />
                                </IconButton>
                              </Box>
                            );
                          })}
                      </>
                    )}
                    <Chip
                      size="small"
                      icon={<AddIcon sx={{ fontSize: '13px !important' }} />}
                      label="More Ad-ons..."
                      clickable
                      onClick={() => setEntryAddonModalOpen(true)}
                      sx={{
                        fontWeight: 700,
                        fontSize: '0.72rem',
                        cursor: 'pointer',
                        bgcolor: '#f0fdf4',
                        color: '#15803d',
                        border: '1px dashed #22c55e',
                        '&:hover': { bgcolor: '#dcfce7' }
                      }}
                    />
                  </Box>
                </Box>
              </Box>

              {/* Product Table Header with Switch Toolbar */}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, px: 0.5, flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#1e293b', fontSize: '0.9rem' }}>
                  Bill Items ({productTableData.length})
                </Typography>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
                  <Button
                    size="small"
                    variant="outlined"
                    onClick={handleAddGeneralItem}
                    sx={{
                      textTransform: 'none',
                      fontWeight: 700,
                      fontSize: '0.75rem',
                      py: 0.35,
                      px: 1.25,
                      borderColor: '#f59e0b',
                      color: '#b45309',
                      bgcolor: '#fffbeb',
                      '&:hover': { bgcolor: '#fef3c7', borderColor: '#d97706' }
                    }}
                  >
                    + General Item
                  </Button>
                  <FormControlLabel
                    control={
                      <Switch
                        size="small"
                        checked={isManualCalcSize}
                        onChange={(e) => setIsManualCalcSize(e.target.checked)}
                        color="success"
                      />
                    }
                    label={
                      <Typography variant="caption" sx={{ fontWeight: 800, color: isManualCalcSize ? '#15803d' : '#64748b', userSelect: 'none' }}>
                        ✏️ Edit Calc Size (W×H)
                      </Typography>
                    }
                    sx={{ m: 0 }}
                  />
                </Box>
              </Box>

              {/* Product Table */}
              <TableContainer component={Paper} onKeyDown={handleGridKeyDown} sx={{ mb: 2, border: '1px solid #e9ecef' }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: '#2e7d32', '& th': { bgcolor: '#2e7d32 !important' } }}>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 55 }} align="center">S#</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 140 }}>Product</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 140 }}>Comments</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 135 }} align="center">Entered Size (W×H)</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 65 }} align="center">Pcs</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 135 }} align="center">Calc / Avail (W×H)</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 95 }} align="center">Qty (Sq Ft)</TableCell>
                      {isDirectTemperedMode && (
                        <>
                          <TableCell sx={{ fontWeight: 'bold', py: 1, color: '#f3e8ff !important', bgcolor: '#6b21a8 !important', width: 78, whiteSpace: 'nowrap' }} align="center">C Size</TableCell>
                          <TableCell sx={{ fontWeight: 'bold', py: 1, color: '#f3e8ff !important', bgcolor: '#6b21a8 !important', width: 74, whiteSpace: 'nowrap' }} align="right">C Rate</TableCell>
                        </>
                      )}
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 140 }}>Ad On&apos;s</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 95 }} align="right">Glass Rate</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 90 }} align="right">Glass Total</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 90 }} align="right">Ad Ons Total</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 95 }} align="right">Net Total</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 45 }} align="center">Copy</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 45 }} align="center">Move</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 45 }} align="center">Delete</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {productTableData.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={isDirectTemperedMode ? 17 : 15} align="center" sx={{ py: 4 }}>
                          <Typography variant="body2" color="text.secondary">
                            No products added yet
                          </Typography>
                        </TableCell>
                      </TableRow>
                    ) : (
                      productTableData.map((product, index) => {
                        const rowColors = [
                          '#e8f4fd', // light blue
                          '#e8f8f0', // light green
                          '#f3e8fd', // light purple
                          '#fef9e7', // light yellow
                          '#fdecea', // light red
                          '#e8f6fd', // light cyan
                        ];
                        const rowBg = rowColors[index % rowColors.length];
                        return (
                          <TableRow
                            key={product.id}
                            onClick={() => setActiveRowId(product.id)}
                            sx={{
                              bgcolor: rowBg,
                              outline: activeRowId === product.id ? '2px solid #0284c7' : 'none',
                              '&:hover': { filter: 'brightness(0.96)' },
                              transition: 'background-color 0.15s'
                            }}
                          >
                            <TableCell sx={{ py: 0.5, px: 0.5 }} align="center">
                              <TextField
                                size="small"
                                value={product.serial_no ?? (index + 1)}
                                onChange={(e) => updateRowSerial(product.id, e.target.value)}
                                onFocus={(e) => {
                                  e.target.select();
                                  setActiveRowId(product.id);
                                }}
                                inputProps={{ ...gridNavProps(index, 'serial_no') }}
                                sx={{
                                  width: 48,
                                  '& .MuiInputBase-input': {
                                    padding: '3px 4px',
                                    textAlign: 'center',
                                    fontWeight: 'bold',
                                    fontSize: '0.8rem',
                                    color: '#1e293b',
                                    bgcolor: 'rgba(255,255,255,0.85)',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '4px'
                                  }
                                }}
                              />
                            </TableCell>
                            <TableCell sx={{ py: 0.5, fontWeight: 700 }}>
                              {(() => {
                                const isGeneralRow = Boolean(
                                  product.is_general ||
                                  product.pro_id === 3 ||
                                  product.pro_title === 'General Product' ||
                                  product.pro_title?.toLowerCase().includes('general product')
                                );
                                if (isGeneralRow) {
                                  return (
                                    <TextField
                                      size="small"
                                      fullWidth
                                      value={product.pro_title || ''}
                                      placeholder="Product Name..."
                                      onChange={(e) => updateRowTitle(product.id, e.target.value)}
                                      onFocus={(e) => {
                                        e.target.select();
                                        setActiveRowId(product.id);
                                      }}
                                      inputProps={{ ...gridNavProps(index, 'pro_title') }}
                                      sx={{
                                        minWidth: 150,
                                        '& .MuiInputBase-input': {
                                          padding: '4px 8px',
                                          fontWeight: 700,
                                          fontSize: '0.85rem',
                                          bgcolor: 'rgba(255,255,255,0.95)',
                                          border: '1.5px solid #f59e0b',
                                          borderRadius: '4px'
                                        }
                                      }}
                                    />
                                  );
                                }
                                const prevRow = index > 0 ? productTableData[index - 1] : null;
                                const prevIsGeneral = Boolean(
                                  prevRow?.is_general ||
                                  prevRow?.pro_id === 3 ||
                                  prevRow?.pro_title === 'General Product'
                                );
                                const isRepeated = index > 0 && !prevIsGeneral && (
                                  (product.pro_id && product.pro_id === prevRow?.pro_id) ||
                                  (product.pro_title && product.pro_title === prevRow?.pro_title)
                                );
                                const toggleRowTempered = (e) => {
                                  e.stopPropagation();
                                  setProductTableData(prev => prev.map(row => {
                                    if (row.id !== product.id) return row;
                                    const nextTemp = row.is_tempered ? 0 : 1;
                                    const catProd = findCatalogProduct(products, row.pro_id);
                                    return {
                                      ...row,
                                      is_tempered: nextTemp,
                                      cost_price: catProd ? getProductCostPrice(catProd, nextTemp) : getProductCostPrice(row, nextTemp),
                                    };
                                  }));
                                };
                                if (isRepeated) {
                                  return (
                                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                                      <Typography variant="body2" sx={{ color: '#94a3b8', fontStyle: 'italic', fontSize: '0.8rem' }}>
                                        "
                                      </Typography>
                                      <Tooltip title={product.is_tempered ? 'Tempered (click to switch to Simple)' : 'Simple (click to switch to Tempered)'}>
                                        <Chip
                                          size="small"
                                          clickable
                                          label={product.is_tempered ? 'Temp' : 'Simple'}
                                          onClick={toggleRowTempered}
                                          sx={{
                                            height: 18,
                                            fontSize: '0.62rem',
                                            fontWeight: 700,
                                            bgcolor: product.is_tempered ? '#e0f2fe' : '#f1f5f9',
                                            color: product.is_tempered ? '#0369a1' : '#64748b',
                                            border: product.is_tempered ? '1px solid #38bdf8' : '1px solid #cbd5e1',
                                            '& .MuiChip-label': { px: 0.6 },
                                          }}
                                        />
                                      </Tooltip>
                                    </Box>
                                  );
                                }
                                return (
                                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
                                    <span>{product.pro_title}</span>
                                    <Tooltip title={product.is_tempered ? 'Tempered (click to switch to Simple)' : 'Simple (click to switch to Tempered)'}>
                                      <Chip
                                        size="small"
                                        clickable
                                        label={product.is_tempered ? 'Temp' : 'Simple'}
                                        onClick={toggleRowTempered}
                                        sx={{
                                          height: 18,
                                          fontSize: '0.62rem',
                                          fontWeight: 700,
                                          bgcolor: product.is_tempered ? '#e0f2fe' : '#f1f5f9',
                                          color: product.is_tempered ? '#0369a1' : '#64748b',
                                          border: product.is_tempered ? '1px solid #38bdf8' : '1px solid #cbd5e1',
                                          '& .MuiChip-label': { px: 0.6 },
                                        }}
                                      />
                                    </Tooltip>
                                  </Box>
                                );
                              })()}
                            </TableCell>
                            <TableCell sx={{ py: 1 }}>
                              <TextField
                                size="small"
                                placeholder="Particular comments..."
                                value={product.comments || ''}
                                onChange={(e) => updateRowComments(product.id, e.target.value)}
                                onFocus={(e) => {
                                  e.target.select();
                                  setActiveRowId(product.id);
                                }}
                                inputProps={{ ...gridNavProps(index, 'comments') }}
                                sx={{
                                  width: '100%',
                                  minWidth: 140,
                                  '& .MuiInputBase-input': {
                                    padding: '5px 8px',
                                    textAlign: 'left',
                                    fontSize: '0.88rem'
                                  }
                                }}
                              />
                            </TableCell>
                            <TableCell sx={{ py: 0.5, minWidth: 135 }} align="center">
                              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                                <TextField
                                  size="small"
                                  type="number"
                                  value={product.width_in ?? ''}
                                  placeholder="W"
                                  onChange={(e) => updateRowEnteredDimension(product.id, 'width_in', e.target.value)}
                                  onFocus={(e) => {
                                    e.target.select();
                                    setActiveRowId(product.id);
                                  }}
                                  sx={{
                                    width: 54,
                                    '& .MuiInputBase-input': {
                                      padding: '5px 4px',
                                      textAlign: 'center',
                                      fontSize: '0.88rem',
                                      fontWeight: 700,
                                      color: '#1e293b',
                                      bgcolor: 'rgba(255,255,255,0.95)',
                                      border: '1px solid #94a3b8',
                                      borderRadius: '4px'
                                    }
                                  }}
                                  inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'width_in') }}
                                />
                                <Typography variant="caption" sx={{ fontWeight: 900, color: '#64748b' }}>×</Typography>
                                <TextField
                                  size="small"
                                  type="number"
                                  value={product.height_in ?? ''}
                                  placeholder="H"
                                  onChange={(e) => updateRowEnteredDimension(product.id, 'height_in', e.target.value)}
                                  onFocus={(e) => {
                                    e.target.select();
                                    setActiveRowId(product.id);
                                  }}
                                  sx={{
                                    width: 54,
                                    '& .MuiInputBase-input': {
                                      padding: '5px 4px',
                                      textAlign: 'center',
                                      fontSize: '0.88rem',
                                      fontWeight: 700,
                                      color: '#1e293b',
                                      bgcolor: 'rgba(255,255,255,0.95)',
                                      border: '1px solid #94a3b8',
                                      borderRadius: '4px'
                                    }
                                  }}
                                  inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'height_in') }}
                                />
                              </Box>
                            </TableCell>
                            <TableCell sx={{ py: 0.5, px: 0.5 }} align="center">
                              <TextField
                                size="small"
                                type="number"
                                value={product.pieces || 1}
                                onChange={(e) => updateRowPieces(product.id, e.target.value)}
                                onFocus={(e) => {
                                  e.target.select();
                                  setActiveRowId(product.id);
                                }}
                                sx={{
                                  width: 58,
                                  '& .MuiInputBase-input': {
                                    padding: '5px 4px',
                                    textAlign: 'center',
                                    fontWeight: 'bold',
                                    fontSize: '0.9rem',
                                    bgcolor: 'rgba(255,255,255,0.85)',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '4px'
                                  }
                                }}
                                inputProps={{ min: 1, step: 1, ...gridNavProps(index, 'pieces') }}
                              />
                            </TableCell>
                            <TableCell sx={{ py: 0.5, minWidth: 135 }} align="center">
                              {isManualCalcSize ? (
                                <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 0.5 }}>
                                  <TextField
                                    size="small"
                                    type="number"
                                    value={product.calc_width ?? ''}
                                    placeholder="W"
                                    onChange={(e) => updateRowCalcDimension(product.id, 'calc_width', e.target.value)}
                                    onFocus={(e) => {
                                      e.target.select();
                                      setActiveRowId(product.id);
                                    }}
                                    sx={{
                                      width: 54,
                                      '& .MuiInputBase-input': {
                                        padding: '5px 4px',
                                        textAlign: 'center',
                                        fontSize: '0.88rem',
                                        fontWeight: 700,
                                        color: '#15803d',
                                        bgcolor: '#f0fdf4',
                                        border: '1px solid #86efac',
                                        borderRadius: '4px'
                                      }
                                    }}
                                    inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'calc_width') }}
                                  />
                                  <Typography variant="caption" sx={{ fontWeight: 900, color: '#15803d' }}>×</Typography>
                                  <TextField
                                    size="small"
                                    type="number"
                                    value={product.calc_height ?? ''}
                                    placeholder="H"
                                    onChange={(e) => updateRowCalcDimension(product.id, 'calc_height', e.target.value)}
                                    onFocus={(e) => {
                                      e.target.select();
                                      setActiveRowId(product.id);
                                    }}
                                    sx={{
                                      width: 54,
                                      '& .MuiInputBase-input': {
                                        padding: '5px 4px',
                                        textAlign: 'center',
                                        fontSize: '0.88rem',
                                        fontWeight: 700,
                                        color: '#15803d',
                                        bgcolor: '#f0fdf4',
                                        border: '1px solid #86efac',
                                        borderRadius: '4px'
                                      }
                                    }}
                                    inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'calc_height') }}
                                  />
                                </Box>
                              ) : (
                                <Typography sx={{ fontSize: '0.9rem', fontWeight: 700, color: '#15803d' }}>
                                  {product.calc_width && product.calc_height ? `${product.calc_width}" × ${product.calc_height}"` : '-'}
                                </Typography>
                              )}
                            </TableCell>
                            <TableCell sx={{ py: 1 }} align="center">
                              <TextField
                                size="small"
                                type="number"
                                value={product.quantity}
                                onChange={(e) => updateRowQuantity(product.id, e.target.value)}
                                onFocus={(e) => {
                                  e.target.select();
                                  setActiveRowId(product.id);
                                }}
                                sx={{
                                  width: 88,
                                  '& .MuiInputBase-input': {
                                    padding: '5px 6px',
                                    textAlign: 'center',
                                    fontWeight: 'bold',
                                    fontSize: '0.9rem'
                                  }
                                }}
                                inputProps={{ min: 0.01, step: 'any', ...gridNavProps(index, 'quantity') }}
                              />
                            </TableCell>
                            {isDirectTemperedMode && (
                              <>
                                <TableCell sx={{ py: 1, bgcolor: 'rgba(124, 58, 237, 0.06)' }} align="center">
                                  <TextField
                                    size="small"
                                    type="number"
                                    value={product.company_qnty ?? product.quantity ?? ''}
                                    placeholder={String(product.quantity ?? '')}
                                    onChange={(e) => updateRowCompanyField(product.id, 'company_qnty', e.target.value)}
                                    onFocus={(e) => {
                                      e.target.select();
                                      setActiveRowId(product.id);
                                    }}
                                    sx={{
                                      width: 70,
                                      '& .MuiInputBase-input': {
                                        padding: '5px 4px',
                                        textAlign: 'center',
                                        fontWeight: 800,
                                        fontSize: '0.85rem',
                                        color: '#581c87',
                                        bgcolor: '#faf5ff',
                                        borderRadius: '4px',
                                      },
                                    }}
                                    inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'company_qnty') }}
                                  />
                                </TableCell>
                                <TableCell sx={{ py: 1, bgcolor: 'rgba(124, 58, 237, 0.06)' }} align="right">
                                  <TextField
                                    size="small"
                                    type="number"
                                    value={product.company_rate ?? ''}
                                    placeholder="0"
                                    onChange={(e) => updateRowCompanyField(product.id, 'company_rate', e.target.value)}
                                    onFocus={(e) => {
                                      e.target.select();
                                      setActiveRowId(product.id);
                                    }}
                                    sx={{
                                      width: 68,
                                      '& .MuiInputBase-input': {
                                        padding: '5px 4px',
                                        textAlign: 'right',
                                        fontWeight: 800,
                                        fontSize: '0.85rem',
                                        color: '#581c87',
                                        bgcolor: '#faf5ff',
                                        borderRadius: '4px',
                                      },
                                    }}
                                    inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'company_rate') }}
                                  />
                                </TableCell>
                              </>
                            )}
                            <TableCell sx={{ py: 1 }}>
                              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, alignItems: 'center' }}>
                                {Array.isArray(product.selected_addons) && product.selected_addons.map(addon => {
                                  const aId = addon.id || addon.addon_id;
                                  const aPrice = addon.sale_price ?? addon.addon?.sale_price ?? 0;
                                  return (
                                    <Chip
                                      key={aId}
                                      size="small"
                                      label={`${addon.name || addon.addon?.name} (+${aPrice})`}
                                      onDelete={() => removeRowAddon(product.id, aId)}
                                      clickable
                                      onClick={() => {
                                        setActiveRowId(product.id);
                                        setRowAddonTarget(product);
                                        setRowAddonModalOpen(true);
                                      }}
                                      title="Click to edit add-on price"
                                      sx={{
                                        bgcolor: '#ecfdf5',
                                        color: '#065f46',
                                        fontWeight: 700,
                                        fontSize: '0.72rem',
                                        border: '1px solid #a7f3d0',
                                        cursor: 'pointer',
                                        '&:hover': { bgcolor: '#d1fae5' }
                                      }}
                                    />
                                  );
                                })}
                                <Chip
                                  size="small"
                                  icon={<AddIcon sx={{ fontSize: '13px !important' }} />}
                                  label="Ad-on"
                                  clickable
                                  onClick={() => {
                                    setActiveRowId(product.id);
                                    setRowAddonTarget(product);
                                    setRowAddonModalOpen(true);
                                  }}
                                  sx={{
                                    bgcolor: '#f0fdf4',
                                    color: '#15803d',
                                    fontWeight: 700,
                                    fontSize: '0.72rem',
                                    border: '1px dashed #22c55e',
                                    '&:hover': { bgcolor: '#dcfce7' }
                                  }}
                                />
                              </Box>
                            </TableCell>
                            <TableCell sx={{ py: 1, whiteSpace: 'normal', overflow: 'visible', verticalAlign: 'top' }} align="right">
                              {(() => {
                                const cp = getCartLineCostRate(product, products);
                                const belowCost = cp > 0 && parseFloat(product.rate) < cp;
                                const rowLastInfo = rowLastRates[product.pro_id] || product.last_rate_info || (product.last_rate != null ? { last_rate: product.last_rate } : null);
                                const rowLastRate = rowLastInfo?.last_rate != null ? parseFloat(rowLastInfo.last_rate) : null;
                                return (
                                  <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 0.25 }}>
                                    {rowLastRate != null && (
                                      <Tooltip
                                        title={
                                          rowLastInfo?.bill_number
                                            ? `Last charged: PKR ${rowLastRate} on ${rowLastInfo.bill_type || 'Bill'} #${rowLastInfo.bill_number}${rowLastInfo.date ? ` (${new Date(rowLastInfo.date).toLocaleDateString()})` : ''}. Click to apply.`
                                            : `Last charged rate: PKR ${rowLastRate}. Click to apply.`
                                        }
                                        arrow
                                      >
                                        <Chip
                                          size="small"
                                          label={`Last: ${rowLastRate}`}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            updateRowRate(product.id, rowLastRate);
                                            showSnackbar(`Applied last charged rate: PKR ${rowLastRate} for ${product.pro_title}`, 'success');
                                          }}
                                          sx={{
                                            fontSize: '0.65rem',
                                            fontWeight: 800,
                                            height: 18,
                                            cursor: 'pointer',
                                            bgcolor: '#ecfdf5',
                                            color: '#047857',
                                            border: '1px solid #10b981',
                                            boxShadow: '0 1px 2px rgba(16,185,129,0.15)',
                                            mb: 0.25,
                                            '&:hover': { bgcolor: '#d1fae5', borderColor: '#059669' }
                                          }}
                                        />
                                      </Tooltip>
                                    )}
                                    <TextField
                                      size="small"
                                      type="number"
                                      value={product.rate}
                                      onChange={(e) => updateRowRate(product.id, e.target.value)}
                                      onFocus={(e) => {
                                        e.target.select();
                                        setActiveRowId(product.id);
                                      }}
                                      onKeyDown={(e) => {
                                        if ((e.ctrlKey || e.metaKey) && (e.key === 'l' || e.key === 'L' || e.code === 'KeyL')) {
                                          e.preventDefault();
                                          fetchAndApplyLastRate({
                                            cusId: formSelectedCustomer?.cus_id,
                                            proId: product.pro_id,
                                            proTitle: product.pro_title,
                                            onApply: (rate) => updateRowRate(product.id, rate)
                                          });
                                        }
                                      }}
                                      title="Press Ctrl+L to fetch last rate charged to this customer"
                                      sx={{
                                        width: 90,
                                        '& .MuiInputBase-input': {
                                          padding: '5px 6px',
                                          textAlign: 'right',
                                          fontWeight: 'bold',
                                          fontSize: '0.95rem',
                                          color: belowCost ? '#dc2626' : 'inherit'
                                        },
                                        '& .MuiOutlinedInput-root': {
                                          '& fieldset': {
                                            borderColor: belowCost ? '#dc2626' : undefined,
                                            borderWidth: belowCost ? 2 : undefined
                                          }
                                        }
                                      }}
                                      inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'rate') }}
                                    />
                                    {product.addons_rate > 0 && (
                                      <Typography variant="caption" sx={{ display: 'block', color: '#059669', fontWeight: 700, fontSize: '0.7rem' }}>
                                        +{product.addons_rate} ad-ons
                                      </Typography>
                                    )}
                                    {belowCost ? (
                                      <Typography variant="caption" sx={{ color: '#dc2626', display: 'block', mt: 0.25, fontWeight: 600, whiteSpace: 'normal', lineHeight: 1.3 }}>
                                        ⚠️ Below {product.is_tempered ? 'Temp' : 'Simple'} cost ({fmtRateQty(cp)})
                                      </Typography>
                                    ) : null}
                                  </Box>
                                );
                              })()}
                            </TableCell>
                            {/* Glass Total */}
                            <TableCell sx={{ py: 1, fontWeight: 700, color: '#166534' }} align="right">
                              {parseFloat(product.glass_amount ?? (parseFloat(product.quantity || 0) * parseFloat(product.rate || 0)) ?? 0).toFixed(0)}
                            </TableCell>

                            {/* Ad Ons Total */}
                            <TableCell sx={{ py: 1, fontWeight: 700, color: '#065f46' }} align="right">
                              {parseFloat(product.addons_amount ?? (parseFloat(product.quantity || 0) * parseFloat(product.addons_rate || 0)) ?? 0).toFixed(0)}
                            </TableCell>

                            {/* Net Total */}
                            <TableCell sx={{ py: 1, fontWeight: 900, color: '#0f172a' }} align="right">
                              {parseFloat(product.amount || 0).toFixed(0)}
                            </TableCell>
                            <TableCell sx={{ py: 1 }} align="center">
                              <Tooltip title="Duplicate Row (Ctrl + +)">
                                <IconButton
                                  size="small"
                                  onClick={() => {
                                    setActiveRowId(product.id);
                                    setDuplicateTargetRow(product);
                                    setDuplicateDialogOpen(true);
                                  }}
                                  sx={{ p: 0.5, color: '#0284c7', '&:hover': { bgcolor: '#e0f2fe' } }}
                                >
                                  <ContentCopyIcon sx={{ fontSize: 16 }} />
                                </IconButton>
                              </Tooltip>
                            </TableCell>
                            <TableCell sx={{ py: 1 }} align="center">
                              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.25, alignItems: 'center' }}>
                                <Tooltip title="Move up">
                                  <span>
                                    <IconButton
                                      size="small"
                                      disabled={index === 0}
                                      onClick={() => moveProductRow(index, -1)}
                                      sx={{ p: 0.25, color: 'primary.main', '&:disabled': { opacity: 0.3 } }}
                                    >
                                      <ArrowUpIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                                <Tooltip title="Move down">
                                  <span>
                                    <IconButton
                                      size="small"
                                      disabled={index === productTableData.length - 1}
                                      onClick={() => moveProductRow(index, 1)}
                                      sx={{ p: 0.25, color: 'primary.main', '&:disabled': { opacity: 0.3 } }}
                                    >
                                      <ArrowDownIcon sx={{ fontSize: 16 }} />
                                    </IconButton>
                                  </span>
                                </Tooltip>
                              </Box>
                            </TableCell>
                            <TableCell sx={{ py: 1 }} align="center">
                              <IconButton
                                size="small"
                                onClick={() => handleRemoveProductFromTable(product.id)}
                                sx={{ color: 'error.main' }}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                    {productTableData.length > 0 && (
                      <TableRow sx={{ bgcolor: '#1b5e20', borderTop: '2px solid #dee2e6', '& td': { bgcolor: '#1b5e20 !important', color: 'white !important' } }}>
                        <TableCell colSpan={isDirectTemperedMode ? 10 : 8} sx={{ py: 1.5, fontWeight: 800, textAlign: 'right', fontSize: '0.95rem' }}>
                          Summary Totals:
                        </TableCell>
                        <TableCell align="right" sx={{ py: 1.5, fontWeight: 800, fontSize: '0.85rem', color: '#e2e8f0 !important' }}>
                          —
                        </TableCell>
                        <TableCell align="right" sx={{ py: 1.5, fontWeight: 800, fontSize: '0.95rem', color: '#bbf7d0 !important' }}>
                          PKR {calculateGlassTotal()}
                        </TableCell>
                        <TableCell align="right" sx={{ py: 1.5, fontWeight: 800, fontSize: '0.95rem', color: '#a7f3d0 !important' }}>
                          PKR {calculateAddonsTotal()}
                        </TableCell>
                        <TableCell align="right" sx={{ py: 1.5, fontWeight: 800, fontSize: '0.95rem', color: '#86efac !important' }}>
                          PKR {calculateTotalAmount()}
                        </TableCell>
                        <TableCell colSpan={3} sx={{ py: 1.5 }} />
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Direct Tempered Live Profit & Company Cost Summary (internal preview only) */}
              {isDirectTemperedMode && productTableData.length > 0 && (
                <Paper
                  elevation={0}
                  sx={{
                    mb: 2,
                    p: 1.75,
                    borderRadius: 2,
                    bgcolor: '#faf5ff',
                    border: '1.5px solid #c084fc',
                  }}
                >
                  <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 1, mb: 1 }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.86rem', color: '#581c87' }}>
                      🔥 Direct Tempered Summary {directTemperedCompany?.cus_name ? `— Supplier: ${directTemperedCompany.cus_name}` : '— Select Tempering Company above'}
                    </Typography>
                    <Chip
                      size="small"
                      label="Direct Transfer · No Stock Deduction"
                      sx={{ fontWeight: 800, fontSize: '0.7rem', bgcolor: '#f3e8ff', color: '#6b21a8', border: '1px solid #d8b4fe' }}
                    />
                  </Box>
                  <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(5, 1fr)' }, gap: 1.25 }}>
                    <Box sx={{ p: 1, borderRadius: 1.5, bgcolor: '#ffffff', border: '1px solid #e9d5ff' }}>
                      <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b' }}>CUSTOMER BILLED</Typography>
                      <Typography sx={{ fontSize: '0.92rem', fontWeight: 900, color: '#0f172a' }}>
                        {directTemperedSummary.customerQty} SqFt · Rs {directTemperedSummary.customerTotal.toLocaleString()}
                      </Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1.5, bgcolor: '#ffffff', border: '1px solid #e9d5ff' }}>
                      <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#6b21a8' }}>COMPANY RETURNED</Typography>
                      <Typography sx={{ fontSize: '0.92rem', fontWeight: 900, color: '#6b21a8' }}>
                        {directTemperedSummary.companyQty} SqFt · Rs {directTemperedSummary.companyCost.toLocaleString()}
                      </Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1.5, bgcolor: '#ffffff', border: '1px solid #e9d5ff' }}>
                      <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#0369a1' }}>RATE MARGIN PROFIT</Typography>
                      <Typography sx={{ fontSize: '0.92rem', fontWeight: 900, color: '#0369a1' }}>
                        Rs {directTemperedSummary.rateMarginProfit.toLocaleString()}
                      </Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1.5, bgcolor: '#ffffff', border: '1px solid #e9d5ff' }}>
                      <Typography sx={{ fontSize: '0.68rem', fontWeight: 700, color: '#b45309' }}>
                        SAVED SIZE ({directTemperedSummary.savedQty} SqFt)
                      </Typography>
                      <Typography sx={{ fontSize: '0.92rem', fontWeight: 900, color: '#b45309' }}>
                        Rs {directTemperedSummary.savedQtyProfit.toLocaleString()}
                      </Typography>
                    </Box>
                    <Box sx={{ p: 1, borderRadius: 1.5, bgcolor: '#ecfdf5', border: '1.5px solid #34d399' }}>
                      <Typography sx={{ fontSize: '0.68rem', fontWeight: 800, color: '#065f46' }}>TOTAL PROFIT</Typography>
                      <Typography sx={{ fontSize: '1rem', fontWeight: 900, color: '#047857' }}>
                        Rs {directTemperedSummary.totalProfit.toLocaleString()}
                      </Typography>
                    </Box>
                  </Box>
                </Paper>
              )}

              {/* Payment Details */}
              <Box sx={{ mt: 2, p: 2, display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                {/* Left Section - Payment Fields */}
                <Box sx={{
                  flex: '1 1 48%',
                  minWidth: '300px',
                  border: '1px solid #e0e0e0',
                  borderRadius: 2,
                  p: 2,
                  bgcolor: '#fafafa',
                  display: 'flex',
                  flexDirection: 'column'
                }}>
                  {/* Transport & Fitter Options Row - In Payment Section Upper Part */}
                  <Box sx={{ display: 'flex', gap: 2, flexWrap: 'wrap', mb: 2, pb: 2, borderBottom: '1px solid #e2e8f0' }}>
                    {/* Transport Options */}
                    <Box sx={{ flex: '1 1 300px', minWidth: 300 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#6f42c1', display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.75 }}>
                        🚚 Transport Options
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                        <Autocomplete
                          size="small"
                          fullWidth
                          sx={{ minWidth: 300, flex: 1 }}
                          options={transportAccounts || []}
                          getOptionLabel={(option) => formatTransportAccountLabel(option)}
                          filterOptions={filterCustomerDropdown}
                          value={transportAccounts.find(account => account.cus_id === newTransport.accountId) || null}
                          onChange={(event, newValue) => {
                            setNewTransport((prev) => ({
                              ...prev,
                              accountId: newValue ? newValue.cus_id : '',
                              accountName: newValue ? formatTransportAccountLabel(newValue) : '',
                            }));
                          }}
                          isOptionEqualToValue={(option, value) => option.cus_id === value?.cus_id}
                          autoSelect={true}
                          autoHighlight={true}
                          openOnFocus={true}
                          selectOnFocus={true}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              placeholder="Select Transport Account"
                              onFocus={(e) => e.target.select()}
                              sx={{ bgcolor: 'white' }}
                            />
                          )}
                        />
                        <Button
                          variant="contained"
                          onClick={handleAddTransport}
                          sx={{
                            bgcolor: '#6f42c1',
                            color: 'white',
                            fontWeight: 700,
                            minWidth: 38,
                            width: 38,
                            height: 38,
                            p: 0,
                            fontSize: '1.2rem',
                            '&:hover': { bgcolor: '#5a2d91' }
                          }}
                        >
                          +
                        </Button>
                      </Box>
                      {transportOptions.length > 0 && (
                        <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                          {transportOptions.map((transport) => (
                            <Chip
                              key={transport.id}
                              size="small"
                              label={transport.accountName}
                              onDelete={() => handleRemoveTransport(transport.id)}
                              color="primary"
                              variant="outlined"
                            />
                          ))}
                        </Box>
                      )}
                    </Box>

                    {/* Fitter Options (Without amount input - amount is below labour in right payment section) */}
                    <Box sx={{ flex: '1 1 300px', minWidth: 300 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#0284c7', display: 'flex', alignItems: 'center', gap: 0.5, mb: 0.75 }}>
                        🔧 Fitter Options
                      </Typography>
                      <Box sx={{ display: 'flex', gap: 0.75, alignItems: 'center' }}>
                        <Autocomplete
                          size="small"
                          fullWidth
                          sx={{ minWidth: 300, flex: 1 }}
                          options={fitterAccounts}
                          getOptionLabel={(option) => `${option.cus_name} (${option.customer_type?.cus_type_title || option.cus_type_name || 'Account'})`}
                          filterOptions={filterCustomerDropdown}
                          value={fitterAccounts.find(account => account.cus_id === parseInt(newFitter.accountId)) || null}
                          noOptionsText="No fitter accounts found"
                          onChange={(event, newValue) => {
                            setNewFitter(prev => ({
                              ...prev,
                              accountId: newValue ? newValue.cus_id : '',
                              accountName: newValue ? newValue.cus_name : '',
                            }));
                          }}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              placeholder="Select Fitter Account"
                              sx={{ bgcolor: 'white' }}
                            />
                          )}
                        />
                        <Button
                          variant="contained"
                          onClick={handleAddFitter}
                          sx={{
                            bgcolor: '#0284c7',
                            color: 'white',
                            fontWeight: 700,
                            minWidth: 38,
                            width: 38,
                            height: 38,
                            p: 0,
                            fontSize: '1.2rem',
                            '&:hover': { bgcolor: '#0369a1' }
                          }}
                        >
                          +
                        </Button>
                      </Box>
                      {fitterOptions.length > 0 && (
                        <Box sx={{ mt: 0.75, display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
                          {fitterOptions.map((fitter) => (
                            <Chip
                              key={fitter.id}
                              size="small"
                              label={fitter.accountName}
                              onDelete={() => handleRemoveFitter(fitter.id)}
                              color="info"
                              variant="filled"
                              sx={{ fontWeight: 600 }}
                            />
                          ))}
                        </Box>
                      )}
                    </Box>
                  </Box>

                  {/* First Row - CASH, BANK, BANK ACCOUNT, TOTAL CASH RECEIVED */}
                  <Grid container spacing={1} sx={{ mb: 2 }}>
                    <Grid item xs={3}>
                      <Box>
                        {(() => {
                          const effectiveCashAcc = resolveCashAccountForUser(customers, null, customerCategories);
                          const isLinkedCash = isUsingLinkedUserCashAccount();
                          return (
                            <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1, gap: 0.5 }}>
                              <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary' }} title={effectiveCashAcc?.cus_name || 'Cash Account'}>
                                CASH{isLinkedCash && effectiveCashAcc?.cus_name ? ` (${effectiveCashAcc.cus_name})` : ''}
                              </Typography>
                              <Typography variant="caption" sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>
                                Bal: {fmtAmt(effectiveCashAcc?.cus_balance ?? 0)}
                              </Typography>
                            </Box>
                          );
                        })()}
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          value={paymentInputValue(paymentData.cash)}
                          onChange={(e) => handlePaymentDataChange('cash', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          inputProps={{ step: 'any' }}
                          sx={{
                            bgcolor: '#2e7d32',
                            borderRadius: 1,
                            '& .MuiOutlinedInput-root': {
                              color: 'white !important',
                              WebkitTextFillColor: 'white !important',
                              '& fieldset': {
                                borderColor: '#1b5e20',
                                borderWidth: '2px'
                              },
                              '&:hover fieldset': {
                                borderColor: '#1b5e20'
                              },
                              '&.Mui-focused fieldset': {
                                borderColor: '#1b5e20'
                              }
                            },
                            '& .MuiInputBase-input': {
                              padding: '8px',
                              fontWeight: 'bold',
                              color: 'white !important',
                              WebkitTextFillColor: 'white !important'
                            },
                            '& .MuiInputBase-input::placeholder': {
                              color: 'rgba(255, 255, 255, 0.7) !important',
                              WebkitTextFillColor: 'rgba(255, 255, 255, 0.7) !important',
                              fontWeight: 'bold',
                              opacity: 1
                            }
                          }}
                          placeholder="0"
                        />
                      </Box>
                    </Grid>
                    <Grid item xs={3}>
                      <Box>
                        <Typography variant="body2" sx={{ mb: 1, fontWeight: 'medium', color: 'text.secondary' }}>
                          BANK
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          value={paymentInputValue(paymentData.bank)}
                          onChange={(e) => handlePaymentDataChange('bank', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          inputProps={{ step: 'any' }}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') {
                              // Only intercept Tab and move focus to BANK ACCOUNT when a bank amount is present
                              if (parseFloat(paymentData.bank || 0) > 0) {
                                e.preventDefault();
                                setTimeout(() => {
                                  const bankAccountInput = document.querySelector('input[placeholder="Select Bank"]');
                                  if (bankAccountInput) {
                                    bankAccountInput.focus();
                                  }
                                }, 0);
                              }
                            }
                          }}
                          sx={{
                            bgcolor: 'white',
                            '& .MuiInputBase-input': {
                              padding: '8px',
                              fontWeight: 'bold',
                              color: '#000000',
                              WebkitTextFillColor: '#000000 !important'
                            },
                            '& .MuiInputBase-input::placeholder': {
                              color: '#000000',
                              WebkitTextFillColor: '#000000 !important',
                              fontWeight: 'bold',
                              opacity: 1
                            }
                          }}
                          placeholder="0"
                        />
                      </Box>
                    </Grid>
                    <Grid item xs={3}>
                      <Box>
                        <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', mb: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary' }}>
                            BANK ACCOUNT
                          </Typography>
                          {paymentData.bankAccountId && (
                            <Typography variant="caption" sx={{ color: 'text.secondary' }}>
                              Bal: {fmtAmt(bankAccounts.find(a => a.cus_id === paymentData.bankAccountId)?.cus_balance ?? 0)}
                            </Typography>
                          )}
                        </Box>
                        <Autocomplete
                          size="small"
                          options={bankAccounts || []}
                          getOptionLabel={(option) => option.cus_name || ''}
                          filterOptions={filterCustomerDropdown}
                          value={bankAccounts.find(account => account.cus_id === paymentData.bankAccountId) || null}
                          onChange={(event, newValue) => {
                            handlePaymentDataChange('bankAccountId', newValue ? newValue.cus_id : '');
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Tab') {
                              e.preventDefault();
                              // Auto-select first bank account on Tab
                              if (bankAccounts.length > 0 && !paymentData.bankAccountId) {
                                handlePaymentDataChange('bankAccountId', bankAccounts[0].cus_id);
                              }
                              // Close dropdown, blur field, and allow natural tab to next element
                              setTimeout(() => {
                                const inputField = document.querySelector('input[placeholder="Select Bank"]');
                                if (inputField) {
                                  inputField.blur();
                                }
                              }, 0);
                            }
                          }}
                          isOptionEqualToValue={(option, value) => option.cus_id === value?.cus_id}
                          autoSelect={true}
                          autoHighlight={true}
                          openOnFocus={true}
                          selectOnFocus={true}
                          renderInput={(params) => (
                            <TextField
                              {...params}
                              placeholder="Select Bank"
                              onFocus={(e) => e.target.select()}
                              sx={{
                                bgcolor: 'white',
                                '& .MuiInputBase-input': {
                                  padding: '8px',
                                  fontWeight: 'bold',
                                  color: '#000000',
                                  WebkitTextFillColor: '#000000 !important'
                                }
                              }}
                            />
                          )}
                        />
                      </Box>
                    </Grid>
                    <Grid item xs={3}>
                      <Box>
                        <Typography variant="body2" sx={{ mb: 1, fontWeight: 'medium', color: 'text.secondary' }}>
                          TOTAL CASH RECEIVED
                        </Typography>
                        <TextField
                          fullWidth
                          size="small"
                          type="number"
                          value={Number(paymentData.totalCashReceived).toFixed(0)}
                          sx={{
                            bgcolor: '#f5f5f5',
                            '& .MuiInputBase-input': {
                              padding: '8px',
                              fontWeight: 'bold',
                              color: '#000000 !important',
                              WebkitTextFillColor: '#000000 !important'
                            }
                          }}
                          disabled
                        />
                      </Box>
                    </Grid>
                  </Grid>

                  {/* Fourth Row - NOTES */}
                  <Box sx={{ mb: 2 }}>
                    <Typography variant="body2" sx={{ mb: 1, fontWeight: 'medium', color: 'text.secondary' }}>
                      NOTES
                    </Typography>
                    <TextField
                      fullWidth
                      multiline
                      rows={2}
                      size="small"
                      value={paymentData.notes ?? ''}
                      onChange={(e) => handlePaymentDataChange('notes', e.target.value)}
                      onFocus={(e) => e.target.select()}
                      sx={{
                        bgcolor: 'white',
                        '& .MuiInputBase-input': {
                          padding: '8px',
                          fontWeight: 'bold',
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important'
                        }
                      }}
                      placeholder="Enter any notes..."
                    />
                  </Box>
                </Box>

                {/* Right Section - Input Fields */}
                <Box sx={{
                  flex: '1 1 48%',
                  minWidth: '300px',
                  border: '1px solid #e0e0e0',
                  borderRadius: 2,
                  p: 2,
                  bgcolor: '#fafafa',
                  display: 'flex',
                  flexDirection: 'column'
                }}>
                  {/* PREVIOUS BALANCE & BILL ADVANCE - Show customer's balance and advance side-by-side */}
                  {formSelectedCustomer && (
                    <Box sx={{ mb: 1.5, display: 'flex', gap: 2, width: '100%' }}>
                      {/* PREV. BALANCE (readonly, warning orange color theme) */}
                      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'warning.main', minWidth: '105px' }}>
                          PREV. BALANCE
                        </Typography>
                        <TextField
                          size="small"
                          type="number"
                          value={parseFloat(formSelectedCustomer?.cus_balance || 0).toFixed(0)}
                          inputProps={{ readOnly: true }}
                          sx={{
                            bgcolor: '#fffbeb',
                            '& .MuiInputBase-input': {
                              padding: '8px',
                              fontWeight: 'bold',
                              color: '#c2410c !important',
                              WebkitTextFillColor: '#c2410c !important'
                            },
                            flex: 1
                          }}
                          placeholder="0"
                        />
                      </Box>

                      {/* BILL ADVANCE (editable, success green color theme) */}
                      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'success.main', minWidth: '95px' }}>
                          BILL ADVANCE
                          {loadedOrderId && parseFloat(paymentData.advancePayment || 0) > 0 && (
                            <Typography component="span" sx={{ fontSize: '0.7rem', display: 'block', color: 'success.dark', fontWeight: 'bold' }}>
                              (Order #{loadedOrderId})
                            </Typography>
                          )}
                        </Typography>
                        <TextField
                          size="small"
                          type="number"
                          value={paymentInputValue(paymentData.advancePayment)}
                          onChange={(e) => handlePaymentDataChange('advancePayment', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          sx={{
                            bgcolor: '#e8f5e9',
                            '& .MuiInputBase-input': {
                              padding: '8px',
                              fontWeight: 'bold',
                              color: '#1b5e20 !important',
                              WebkitTextFillColor: '#1b5e20 !important'
                            },
                            flex: 1
                          }}
                          placeholder="0"
                        />
                      </Box>
                    </Box>
                  )}

                  {/* SUB TOTAL (Product Total Only) - Show for Sale Return */}
                  {billType === 'SALE_RETURN' && (
                    <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                        SUB TOTAL
                      </Typography>
                      <TextField
                        size="small"
                        type="number"
                        value={(() => {
                          const productTotal = productTableData.reduce((sum, product) => sum + parseFloat(product.amount || 0), 0);
                          return productTotal.toFixed(0);
                        })()}
                        sx={{
                          bgcolor: 'white',
                          '& .MuiInputBase-input': {
                            padding: '8px',
                            fontWeight: 'bold',
                            color: '#000000 !important',
                            WebkitTextFillColor: '#000000 !important'
                          },
                          '& .MuiInputBase-input::placeholder': {
                            color: '#000000',
                            WebkitTextFillColor: '#000000 !important',
                            fontWeight: 'bold',
                            opacity: 1
                          },
                          flex: 1
                        }}
                        disabled
                        inputProps={{ readOnly: true }}
                      />
                    </Box>
                  )}

                  {/* TOTAL GLASS PRICE - Hidden for Sale Return */}
                  {billType !== 'SALE_RETURN' && (
                    <Box sx={{ mb: 1.25, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#166534', minWidth: '140px' }}>
                        TOTAL GLASS PRICE
                      </Typography>
                      <TextField
                        size="small"
                        type="number"
                        value={calculateGlassTotal().toFixed(0)}
                        sx={{
                          bgcolor: '#f0fdf4',
                          border: '1px solid #86efac',
                          borderRadius: 1,
                          '& .MuiInputBase-input': {
                            padding: '8px',
                            fontWeight: 800,
                            color: '#166534 !important',
                            WebkitTextFillColor: '#166534 !important'
                          },
                          flex: 1
                        }}
                        inputProps={{ readOnly: true }}
                      />
                    </Box>
                  )}

                  {/* TOTAL AD ON'S - Hidden for Sale Return */}
                  {billType !== 'SALE_RETURN' && (
                    <Box sx={{ mb: 1.25, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 700, color: '#065f46', minWidth: '140px' }}>
                        TOTAL AD ON&apos;S
                      </Typography>
                      <TextField
                        size="small"
                        type="number"
                        value={calculateAddonsTotal().toFixed(0)}
                        sx={{
                          bgcolor: '#ecfdf5',
                          border: '1px solid #a7f3d0',
                          borderRadius: 1,
                          '& .MuiInputBase-input': {
                            padding: '8px',
                            fontWeight: 800,
                            color: '#065f46 !important',
                            WebkitTextFillColor: '#065f46 !important'
                          },
                          flex: 1
                        }}
                        inputProps={{ readOnly: true }}
                      />
                    </Box>
                  )}

                  {/* NET PRODUCT TOTAL - Hidden for Sale Return */}
                  {billType !== 'SALE_RETURN' && (
                    <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 900, color: '#0f172a', minWidth: '140px' }}>
                        NET PRODUCT TOTAL
                      </Typography>
                      <TextField
                        size="small"
                        type="number"
                        value={calculateTotalAmount().toFixed(0)}
                        sx={{
                          bgcolor: '#f8fafc',
                          border: '1.5px solid #0f172a',
                          borderRadius: 1,
                          '& .MuiInputBase-input': {
                            padding: '8px',
                            fontWeight: 900,
                            fontSize: '0.95rem',
                            color: '#000000 !important',
                            WebkitTextFillColor: '#000000 !important'
                          },
                          flex: 1
                        }}
                        inputProps={{ readOnly: true }}
                      />
                    </Box>
                  )}

                  {/* LABOUR */}
                  <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                      LABOUR
                    </Typography>
                    <TextField
                      size="small"
                      type="number"
                      value={paymentInputValue(paymentData.labour)}
                      onChange={(e) => handlePaymentDataChange('labour', e.target.value)}
                      onFocus={(e) => e.target.select()}
                      inputProps={{ step: 'any' }}
                      sx={{
                        bgcolor: 'white',
                        '& .MuiInputBase-input': {
                          padding: '8px',
                          fontWeight: 'bold',
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important'
                        },
                        '& .MuiInputBase-input::placeholder': {
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important',
                          fontWeight: 'bold',
                          opacity: 1
                        },
                        flex: 1
                      }}
                      placeholder="0"
                    />
                  </Box>

                  {/* FITTER (moved on the place of the cutter dropdown) */}
                  <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                      FITTER
                    </Typography>
                    <TextField
                      size="small"
                      type="number"
                      value={paymentInputValue(paymentData.fittingCharges)}
                      onChange={(e) => handlePaymentDataChange('fittingCharges', e.target.value)}
                      onFocus={(e) => e.target.select()}
                      inputProps={{ step: 'any' }}
                      sx={{
                        bgcolor: 'white',
                        '& .MuiInputBase-input': {
                          padding: '8px',
                          fontWeight: 'bold',
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important'
                        },
                        '& .MuiInputBase-input::placeholder': {
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important',
                          fontWeight: 'bold',
                          opacity: 1
                        },
                        flex: 1
                      }}
                      placeholder="0"
                    />
                    {fitterOptions.length > 0 && (
                      <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                        ({fitterOptions.map(f => f.accountName).join(', ')})
                      </Typography>
                    )}
                  </Box>

                  {/* HARDWARE (Fixed to Hardware account) */}
                  <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                      HARDWARE
                    </Typography>
                    <TextField
                      size="small"
                      type="number"
                      value={paymentInputValue(paymentData.hardware)}
                      onChange={(e) => handlePaymentDataChange('hardware', e.target.value)}
                      onFocus={(e) => e.target.select()}
                      inputProps={{ step: 'any' }}
                      sx={{
                        bgcolor: 'white',
                        '& .MuiInputBase-input': {
                          padding: '8px',
                          fontWeight: 'bold',
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important'
                        },
                        '& .MuiInputBase-input::placeholder': {
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important',
                          fontWeight: 'bold',
                          opacity: 1
                        },
                        flex: 1
                      }}
                      placeholder="0"
                    />
                    <Typography variant="body2" sx={{ color: '#059669', fontSize: '0.75rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
                      (Hardware Account)
                    </Typography>
                  </Box>

                  {/* DELIVERY CHARGES (total including transport) */}
                  <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                      DELIVERY CHARGES
                    </Typography>
                    <TextField
                      size="small"
                      type="number"
                      value={paymentInputValue(paymentData.deliveryCharges)}
                      onChange={(e) => handlePaymentDataChange('deliveryCharges', e.target.value)}
                      onFocus={(e) => e.target.select()}
                      inputProps={{ step: 'any' }}
                      sx={{
                        bgcolor: 'white',
                        '& .MuiInputBase-input': {
                          padding: '8px',
                          fontWeight: 'bold',
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important'
                        },
                        '& .MuiInputBase-input::placeholder': {
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important',
                          fontWeight: 'bold',
                          opacity: 1
                        },
                        flex: 1
                      }}
                      placeholder="0"
                    />
                    {calculateTransportTotal() > 0 && (
                      <Typography variant="body2" sx={{ color: 'text.secondary', fontSize: '0.75rem' }}>
                        (includes Transport: {calculateTransportTotal().toFixed(0)})
                      </Typography>
                    )}
                  </Box>

                  {/* DISCOUNT */}
                  <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                    <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                      DISCOUNT
                    </Typography>
                    <TextField
                      size="small"
                      type="number"
                      value={paymentInputValue(paymentData.discount)}
                      onChange={(e) => handlePaymentDataChange('discount', e.target.value)}
                      onFocus={(e) => e.target.select()}
                      inputProps={{ step: 'any' }}
                      sx={{
                        bgcolor: 'white',
                        '& .MuiInputBase-input': {
                          padding: '8px',
                          fontWeight: 'bold',
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important'
                        },
                        '& .MuiInputBase-input::placeholder': {
                          color: '#000000',
                          WebkitTextFillColor: '#000000 !important',
                          fontWeight: 'bold',
                          opacity: 1
                        },
                        flex: 1
                      }}
                      placeholder="0"
                    />
                  </Box>

                  {/* GRAND TOTAL - Show for Sale Return */}
                  {billType === 'SALE_RETURN' && (
                    <Box sx={{ mb: 1.5, display: 'flex', alignItems: 'center', gap: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary', minWidth: '140px' }}>
                        GRAND TOTAL
                      </Typography>
                      <TextField
                        size="small"
                        type="number"
                        value={calculateGrandTotal().toFixed(0)}
                        sx={{
                          bgcolor: 'white',
                          '& .MuiInputBase-input': {
                            padding: '8px',
                            fontWeight: 'bold',
                            color: '#000000 !important',
                            WebkitTextFillColor: '#000000 !important'
                          },
                          '& .MuiInputBase-input::placeholder': {
                            color: '#000000',
                            WebkitTextFillColor: '#000000 !important',
                            fontWeight: 'bold',
                            opacity: 1
                          },
                          flex: 1
                        }}
                        disabled
                        inputProps={{ readOnly: true }}
                      />
                    </Box>
                  )}



                  {/* RETURN PAYMENT - CASH and BANK (Hidden) for Sale Return */}
                  {billType === 'SALE_RETURN' && (
                    <Box sx={{ mb: 2 }}>
                      {/* RETURN (CASH) - Hidden */}
                      <Box sx={{ display: 'none' }}>
                        <TextField
                          size="small"
                          type="number"
                          value={paymentInputValue(paymentData.cash)}
                          onChange={(e) => handlePaymentDataChange('cash', e.target.value)}
                          placeholder="0"
                        />
                      </Box>

                      {/* RETURN (BANK) - Hidden */}
                      <Box sx={{ display: 'none' }}>
                        <TextField
                          size="small"
                          type="number"
                          value={paymentInputValue(paymentData.bank)}
                          onChange={(e) => handlePaymentDataChange('bank', e.target.value)}
                          placeholder="0"
                        />
                      </Box>

                      {/* TOTAL RETURN (CASH + BANK) - Visible */}
                      <Box sx={{
                        p: 1.5,
                        bgcolor: 'error.light',
                        borderRadius: 1,
                        display: 'flex',
                        alignItems: 'center',
                        gap: 1,
                        border: '2px solid',
                        borderColor: 'error.main'
                      }}>
                        <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'error.main', minWidth: '140px' }}>
                          TOTAL RETURN
                        </Typography>
                        <TextField
                          size="small"
                          type="number"
                          value={(() => {
                            const cashReturn = parseFloat(paymentData.cash || 0);
                            const bankReturn = parseFloat(paymentData.bank || 0);
                            const totalReturn = cashReturn + bankReturn;
                            return totalReturn === 0 ? '' : totalReturn.toFixed(0);
                          })()}
                          sx={{
                            bgcolor: 'white',
                            '& .MuiInputBase-input': {
                              fontWeight: 'bold',
                              fontSize: '1.1rem',
                              color: '#000000 !important',
                              WebkitTextFillColor: '#000000 !important',
                              padding: '8px'
                            },
                            '& .MuiInputBase-input::placeholder': {
                              color: '#000000',
                              WebkitTextFillColor: '#000000 !important',
                              fontWeight: 'bold',
                              opacity: 1
                            },
                            flex: 1
                          }}
                          disabled
                          inputProps={{ readOnly: true }}
                        />
                      </Box>
                    </Box>
                  )}

                  {/* RETURN BALANCE SUMMARY - Show for Sale Return */}
                  {billType === 'SALE_RETURN' && (() => {
                    const returnGrandTotal = calculateGrandTotal();
                    const totalRefundVal = (parseFloat(paymentData.cash || 0) || 0) + (parseFloat(paymentData.bank || 0) || 0);
                    const returnCredit = Number((returnGrandTotal - totalRefundVal).toFixed(0));
                    const prevCusBal = parseFloat(formSelectedCustomer?.cus_balance || 0) || 0;
                    const newCusBal = Number((prevCusBal + returnCredit).toFixed(0));
                    return (
                      <Box sx={{
                        mt: 2,
                        p: 2,
                        bgcolor: '#15803d',
                        borderRadius: 1,
                        display: 'flex',
                        gap: 2,
                        width: '100%',
                        alignItems: 'center'
                      }}>
                        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'white', minWidth: '105px' }}>
                            RETURN CREDIT
                          </Typography>
                          <TextField
                            size="small"
                            type="number"
                            value={returnCredit.toFixed(0)}
                            sx={{
                              bgcolor: 'white',
                              borderRadius: 1,
                              '& .MuiInputBase-input': {
                                fontWeight: 'bold',
                                fontSize: '1.1rem',
                                color: '#000000 !important',
                                WebkitTextFillColor: '#000000 !important',
                                padding: '8px'
                              },
                              flex: 1
                            }}
                            disabled
                            inputProps={{ readOnly: true }}
                          />
                        </Box>

                        <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                          <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'white', minWidth: '115px' }}>
                            TOTAL BALANCE
                          </Typography>
                          <TextField
                            size="small"
                            type="number"
                            value={newCusBal.toFixed(0)}
                            sx={{
                              bgcolor: 'white',
                              borderRadius: 1,
                              '& .MuiInputBase-input': {
                                fontWeight: 'bold',
                                fontSize: '1.1rem',
                                color: '#000000 !important',
                                WebkitTextFillColor: '#000000 !important',
                                padding: '8px'
                              },
                              flex: 1
                            }}
                            disabled
                            inputProps={{ readOnly: true }}
                          />
                        </Box>
                      </Box>
                    );
                  })()}

                  {/* BALANCE - Hidden for Sale Return */}
                  {billType !== 'SALE_RETURN' && (
                    <Box sx={{
                      mt: 2,
                      p: 2,
                      bgcolor: 'primary.main',
                      borderRadius: 1,
                      display: 'flex',
                      gap: 2,
                      width: '100%',
                      alignItems: 'center'
                    }}>
                      {/* BILL BALANCE */}
                      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'white', minWidth: '105px' }}>
                          BILL BALANCE
                        </Typography>
                        <TextField
                          size="small"
                          type="number"
                          value={calculateBalance().toFixed(0)}
                          sx={{
                            bgcolor: 'white',
                            borderRadius: 1,
                            '& .MuiInputBase-input': {
                              fontWeight: 'bold',
                              fontSize: '1.1rem',
                              color: '#000000 !important',
                              WebkitTextFillColor: '#000000 !important',
                              padding: '8px'
                            },
                            flex: 1
                          }}
                          disabled
                          inputProps={{ readOnly: true }}
                        />
                      </Box>

                      {/* TOTAL BALANCE */}
                      <Box sx={{ flex: 1, display: 'flex', alignItems: 'center', gap: 1 }}>
                        <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'white', minWidth: '115px' }}>
                          TOTAL BALANCE
                        </Typography>
                        <TextField
                          size="small"
                          type="number"
                          value={(
                            parseFloat(formSelectedCustomer?.cus_balance || 0) - calculateBalance()
                          ).toFixed(0)}
                          sx={{
                            bgcolor: 'white',
                            borderRadius: 1,
                            '& .MuiInputBase-input': {
                              fontWeight: 'bold',
                              fontSize: '1.1rem',
                              color: '#000000 !important',
                              WebkitTextFillColor: '#000000 !important',
                              padding: '8px'
                            },
                            flex: 1
                          }}
                          disabled
                          inputProps={{ readOnly: true }}
                        />
                      </Box>
                    </Box>
                  )}
                </Box>
              </Box>

              {/* Action Buttons */}
              <Box sx={{ mt: 4, display: 'flex', gap: 2 }}>
                <Button
                  variant="outlined"
                  sx={{
                    color: '#ff9800',
                    borderColor: '#ff9800',
                    borderRadius: 2,
                    '&:hover': {
                      bgcolor: 'rgba(255, 152, 0, 0.04)',
                      borderColor: '#f57c00'
                    }
                  }}
                  onClick={async () => {
                    await autoHoldIfActive();
                    clearFormState();
                  }}
                  disabled={loading || savingBill}
                  title="Clear current form only (screen stays in stack)"
                >
                  🧹 Clear Form
                </Button>
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: '#6c757d',
                    color: '#6c757d',
                    borderRadius: 2,
                    '&:hover': {
                      borderColor: '#5a6268',
                      color: '#5a6268'
                    }
                  }}
                  onClick={async () => {
                    await autoHoldIfActive();
                    setCurrentBillData(null);
                    setFormSelectedCustomer(null);
                    setFormSelectedProduct(null);
                    setFormSelectedStore(null);
                    setProductTableData([]);
                    setPaymentData({ ...EMPTY_PAYMENT_DATA });
                    setTransportOptions([]);
                    setLoadedOrderId(null);
                    setCurrentDraftId(null);
                  }}
                >
                  New
                </Button>
                <Button
                  variant="outlined"
                  sx={{
                    borderColor: '#fd7e14',
                    color: '#fd7e14',
                    borderRadius: 2,
                    '&:hover': {
                      borderColor: '#e8690b',
                      color: '#e8690b'
                    }
                  }}
                >
                  Edit
                </Button>
                <Button
                  variant="contained"
                  startIcon={<PrintIcon />}
                  sx={{
                    bgcolor: '#fd7e14',
                    color: 'white',
                    borderRadius: 2,
                    '&:hover': { bgcolor: '#e8690b' }
                  }}
                  onClick={() => handlePrintBill('A4')}
                  disabled={!currentBillData}
                >
                  Print A5
                </Button>
                <Button
                  variant="contained"
                  sx={{
                    bgcolor: '#dc3545',
                    color: 'white',
                    borderRadius: 2,
                    '&:hover': { bgcolor: '#c82333' },
                    opacity: screenStack.length === 1 ? 0.6 : 1
                  }}
                  tabIndex={-1}
                  onClick={cancelCurrentScreen}
                  disabled={screenStack.length === 1}
                  title={screenStack.length === 1 ? 'Reset current screen (cannot cancel - this is the only screen)' : 'Remove current screen from stack'}
                >
                  ✕ Cancel Current
                </Button>
                <Button
                  variant="contained"
                  sx={{
                    bgcolor: '#6c757d',
                    color: 'white',
                    borderRadius: 2,
                    '&:hover': { bgcolor: '#5a6268' }
                  }}
                  tabIndex={-1}
                  onClick={() => setCurrentView('list')}
                  title="Return to sales list (current screen saved)"
                >
                  ← Back to List
                </Button>
                <Button
                  variant="contained"
                  tabIndex={-1}
                  sx={{
                    bgcolor: '#fd7e14',
                    color: 'white',
                    borderRadius: 2,
                    fontWeight: 600,
                    '&:hover': { bgcolor: '#e8690a' }
                  }}
                  onClick={async () => {
                    await handleSaveDraft();
                    clearFormState();
                  }}
                  disabled={isSavingDraft || productTableData.length === 0}
                  title="Hold bill (F9)"
                >
                  {isSavingDraft ? <CircularProgress size={16} sx={{ mr: 1, color: 'white' }} /> : '⏸'} Hold
                </Button>
                <Button
                  variant="outlined"
                  tabIndex={-1}
                  sx={{
                    borderColor: '#fd7e14',
                    color: '#fd7e14',
                    borderRadius: 2,
                    fontWeight: 600,
                    fontSize: '0.8rem',
                    px: 1.2,
                    minWidth: 'auto',
                    whiteSpace: 'nowrap',
                    '&:hover': { bgcolor: '#fff3e0', borderColor: '#e8690a' }
                  }}
                  onClick={() => { fetchDrafts(); setDraftModalOpen(true); }}
                  title="View hold bills"
                >
                  📋 Hold Bills ({drafts.length})
                </Button>
                <Button
                  variant="contained"
                  size="large"
                  startIcon={<SaveIcon />}
                  sx={{
                    background: 'linear-gradient(135deg,#2ecc71 0%,#28a745 50%,#1e7e34 100%)',
                    color: 'white',
                    borderRadius: 3,
                    minWidth: 220,
                    boxShadow: '0 6px 18px rgba(40,167,69,0.18)',
                    textTransform: 'none',
                    fontWeight: 600,
                    transition: 'transform 120ms ease, box-shadow 120ms ease',
                    '&:hover': { transform: 'translateY(-2px)', boxShadow: '0 10px 24px rgba(40,167,69,0.22)' }
                  }}
                  onClick={() => handleSaveBill(false)}
                  disabled={savingBill}
                >
                  {savingBill ? (
                    <>
                      <CircularProgress size={16} sx={{ mr: 1, color: 'white' }} />
                      {editingSale ? 'Updating...' : 'Saving...'}
                    </>
                  ) : (
                    editingSale ? 'Update Sale' : 'Save Sale'
                  )}
                </Button>
              </Box>
            </CardContent>
          </Card>
        </Stack>



        {/* Load Quotation Dialog */}
        <Dialog
          open={loadQuotationDialogOpen}
          onClose={() => setLoadQuotationDialogOpen(false)}
          maxWidth="md"
          fullWidth
          PaperProps={{
            sx: { borderRadius: 3 }
          }}
        >
          <DialogTitle sx={{
            background: 'linear-gradient(45deg, #ed6c02 30%, #ff9800 90%)',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <ReceiptIcon sx={{ mr: 2 }} />
              <Box>
                <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
                  Load Quotation
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.9 }}>
                  Select a quotation to load into the bill
                </Typography>
              </Box>
            </Box>
            <IconButton onClick={() => setLoadQuotationDialogOpen(false)} sx={{ color: 'white' }}>
              <CloseIcon />
            </IconButton>
          </DialogTitle>
          <DialogContent sx={{ p: 2 }}>
            <Box sx={{ mb: 2 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search by customer name or quotation ID..."
                value={quotationSearchTerm}
                onChange={(e) => setQuotationSearchTerm(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon />
                    </InputAdornment>
                  ),
                }}
              />
            </Box>
            <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 400 }}>
              <Table stickyHeader size="small">
                <TableHead>
                  <TableRow>
                    <TableCell>Quotation ID</TableCell>
                    <TableCell>Customer</TableCell>
                    <TableCell>Date</TableCell>
                    <TableCell align="right">Amount</TableCell>
                    <TableCell align="center">Action</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sales
                    .filter(sale => {
                      const isQuotation = sale.bill_type === 'QUOTATION';
                      if (!isQuotation) return false;

                      if (!quotationSearchTerm) return true;

                      const searchLower = quotationSearchTerm.toLowerCase();
                      const matchesName = sale.customer?.cus_name?.toLowerCase().includes(searchLower);
                      const matchesId = sale.sale_id?.toString().includes(searchLower);

                      return matchesName || matchesId;
                    })
                    .map((sale) => (
                      <TableRow key={sale.sale_id} hover>
                        <TableCell>{getBillDisplayNo(sale)}</TableCell>
                        <TableCell>{sale.customer?.cus_name || 'N/A'}</TableCell>
                        <TableCell>{formatDatePK(sale?.created_at) || '—'}</TableCell>
                        <TableCell align="right">{parseFloat(sale.total_amount || 0).toFixed(0)}</TableCell>
                        <TableCell align="center">
                          <Button
                            size="small"
                            variant="contained"
                            color="warning"
                            onClick={() => handleLoadQuotation(sale)}
                            startIcon={<ShoppingCartIcon />}
                          >
                            Load
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  {sales.filter(sale => {
                    const isQuotation = sale.bill_type === 'QUOTATION';
                    if (!isQuotation) return false;

                    if (!quotationSearchTerm) return true;

                    const searchLower = quotationSearchTerm.toLowerCase();
                    const matchesName = sale.customer?.cus_name?.toLowerCase().includes(searchLower);
                    const matchesId = sale.sale_id?.toString().includes(searchLower);

                    return matchesName || matchesId;
                  }).length === 0 && (
                      <TableRow>
                        <TableCell colSpan={5} align="center" sx={{ py: 3 }}>
                          {quotationSearchTerm ? 'No matching quotations found' : 'No quotations found'}
                        </TableCell>
                      </TableRow>
                    )}
                </TableBody>
              </Table>
            </TableContainer>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setLoadQuotationDialogOpen(false)}>Close</Button>
          </DialogActions>
        </Dialog>

        {/* Draft Sales Modal */}
        <Dialog
          open={draftModalOpen}
          onClose={() => setDraftModalOpen(false)}
          maxWidth="md"
          fullWidth
          PaperProps={{
            sx: { borderRadius: 3 }
          }}
        >
          <DialogTitle sx={{
            background: 'linear-gradient(45deg, #f57c00 30%, #ff9800 90%)',
            color: 'white',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <Box sx={{ display: 'flex', alignItems: 'center' }}>
              <SaveIcon sx={{ mr: 2, fontSize: 28 }} />
              <Box>
                <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
                  Draft Sales
                </Typography>
                <Typography variant="caption" sx={{ opacity: 0.9 }}>
                  Load a saved draft or create a new one
                </Typography>
              </Box>
            </Box>
            <IconButton onClick={() => setDraftModalOpen(false)} sx={{ color: 'white' }}>
              <CloseIcon />
            </IconButton>
          </DialogTitle>
          <DialogContent sx={{ p: 2 }}>
            <Box sx={{ mb: 2 }}>
              <TextField
                fullWidth
                size="small"
                placeholder="Search drafts..."
                value={draftSearchTerm}
                onChange={(e) => setDraftSearchTerm(e.target.value)}
                InputProps={{
                  startAdornment: (
                    <InputAdornment position="start">
                      <SearchIcon />
                    </InputAdornment>
                  ),
                }}
              />
            </Box>

            {drafts.length === 0 ? (
              <Box sx={{
                textAlign: 'center',
                py: 4,
                color: 'text.secondary'
              }}>
                <SaveIcon sx={{ fontSize: 48, mb: 2, opacity: 0.3 }} />
                <Typography>
                  No drafts available. Save your current form as a draft to get started!
                </Typography>
              </Box>
            ) : (
              <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 400 }}>
                <Table stickyHeader size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Draft Code</TableCell>
                      <TableCell>Customer</TableCell>
                      <TableCell>Updated</TableCell>
                      <TableCell align="center">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {drafts
                      .filter(draft => {
                        if (!draftSearchTerm) return true;
                        const searchLower = draftSearchTerm.toLowerCase();
                        return (
                          draft.draft_code?.toLowerCase().includes(searchLower) ||
                          draft.customer?.cus_name?.toLowerCase().includes(searchLower)
                        );
                      })
                      .map((draft) => (
                        <TableRow key={draft.draft_id} hover>
                          <TableCell sx={{ fontWeight: 'bold', color: '#f57c00' }}>
                            {draft.draft_code}
                          </TableCell>
                          <TableCell>
                            {draft.customer?.cus_name || 'No customer'}
                          </TableCell>
                          <TableCell>
                            {formatDateTimePK(draft.updated_at)}
                          </TableCell>
                          <TableCell align="center">
                            <Tooltip title="Load this draft">
                              <IconButton
                                size="small"
                                onClick={() => handleLoadDraft(draft)}
                                sx={{ color: '#2196f3' }}
                              >
                                <VisibilityIcon />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Delete this draft">
                              <IconButton
                                size="small"
                                onClick={() => handleDeleteDraft(draft.draft_id, draft.draft_code)}
                                sx={{ color: '#f44336' }}
                              >
                                <DeleteIcon />
                              </IconButton>
                            </Tooltip>
                          </TableCell>
                        </TableRow>
                      ))}
                  </TableBody>
                </Table>
              </TableContainer>
            )}
          </DialogContent>
          <DialogActions sx={{ p: 2, bgcolor: 'grey.50' }}>
            {drafts.length > 0 && (
              <Button
                variant="outlined"
                color="error"
                startIcon={<DeleteIcon />}
                disabled={clearingAllDrafts}
                onClick={handleClearAllDrafts}
                sx={{ mr: 'auto' }}
              >
                {clearingAllDrafts ? 'Clearing…' : 'Clear All'}
              </Button>
            )}
            <Button onClick={() => setDraftModalOpen(false)}>Close</Button>
            {drafts.length > 0 && (
              <Button
                variant="text"
                sx={{ color: '#f57c00' }}
                onClick={() => {
                  fetchDrafts();
                }}
              >
                Refresh
              </Button>
            )}
          </DialogActions>
        </Dialog>
      </Container>
    </DashboardLayout >
  );

  // Helper function to get sort label
  const getSortLabel = (value) => {
    const labels = {
      'created_at-desc': 'Newest First',
      'created_at-asc': 'Oldest First',
      'customer-asc': 'Customer A-Z',
      'customer-desc': 'Customer Z-A',
      'total_amount-desc': 'Amount High-Low',
      'total_amount-asc': 'Amount Low-High'
    };
    return labels[value] || 'Newest First';
  };

  const renderSalesListView = () => (
    <DashboardLayout>
      {listLoading && <LinearProgress sx={{ position: 'sticky', top: 0, zIndex: 10 }} />}
      <Container maxWidth={false} sx={{ py: 4 }}>
        <Stack spacing={4}>
          {/* Header */}
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: { xs: 2, sm: 3 }, flexWrap: 'wrap', py: 1 }}>
            <Box>
              <Typography
                variant="h4"
                component="h1"
                sx={{
                  fontWeight: 800,
                  color: '#0f172a',
                  letterSpacing: '-0.02em',
                  fontSize: { xs: '1.4rem', sm: '1.85rem' },
                  lineHeight: 1.2
                }}
              >
                Sales Management
              </Typography>
            </Box>
            <Button
              variant="contained"
              startIcon={<AddIcon sx={{ fontSize: '1.25rem !important' }} />}
              onClick={() => {
                setCurrentView('create');
                if (!dataLoadedRef.current.form) fetchFormReferenceData(true);
              }}
              sx={{
                background: 'linear-gradient(90deg, #10b981 0%, #059669 45%, #047857 100%)',
                color: '#ffffff',
                px: { xs: 2.5, sm: 3.5 },
                py: { xs: 1, sm: 1.25 },
                borderRadius: '9999px',
                fontSize: { xs: '0.85rem', sm: '0.925rem' },
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                boxShadow: '0 8px 24px -4px rgba(16, 185, 129, 0.45), 0 4px 14px -2px rgba(5, 150, 105, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.35)',
                transition: 'all 0.25s ease-in-out',
                border: 'none',
                whiteSpace: 'nowrap',
                '&:hover': {
                  background: 'linear-gradient(90deg, #059669 0%, #047857 45%, #065f46 100%)',
                  transform: 'translateY(-2px)',
                  boxShadow: '0 12px 30px -4px rgba(16, 185, 129, 0.55), 0 6px 18px -2px rgba(5, 150, 105, 0.45), inset 0 1px 0 rgba(255, 255, 255, 0.45)',
                },
                '&:active': {
                  transform: 'translateY(0)',
                  boxShadow: '0 4px 12px -2px rgba(16, 185, 129, 0.3), 0 3px 8px -2px rgba(5, 150, 105, 0.3)',
                }
              }}
            >
              Add New Sale
            </Button>
          </Box>

          {/* Sales panel — stats, filters & excel grid */}
          <Card sx={{ ...SALES_PAGE_CARD_SX, mb: 3 }}>
            {/* Filters toolbar */}
            <Box sx={{
              px: { xs: 1.5, md: 2 },
              py: 1.5,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
              borderBottom: '1px solid #e2e8f0',
              bgcolor: '#fff',
            }}>
              <Typography sx={{ fontWeight: 700, color: '#1e293b', fontSize: '0.9375rem', display: 'flex', alignItems: 'center', gap: 1 }}>
                <FilterIcon sx={{ color: BRAND.primary.blue, fontSize: 20 }} />
                Filters & Sorting
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.25 }}>
                <Chip
                  size="small"
                  label={`${sales.length} of ${listTotal}`}
                  sx={{
                    bgcolor: BRAND.tint.blue,
                    color: BRAND.primary.blue,
                    fontWeight: 700,
                    height: 32,
                    px: 0.5,
                    fontSize: '0.8125rem',
                    borderRadius: '8px',
                  }}
                />
                <Button
                  onClick={handlePrintSalesList}
                  size="small"
                  variant="contained"
                  startIcon={<PrintIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    bgcolor: BRAND.primary.blue,
                    borderRadius: '8px',
                    height: 32,
                    px: 1.5,
                    '&:hover': { bgcolor: '#1e40af' },
                  }}
                >
                  Print List
                </Button>
                <Button
                  onClick={clearFilters}
                  size="small"
                  variant="outlined"
                  startIcon={<ClearIcon sx={{ fontSize: 18 }} />}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 600,
                    color: '#64748b',
                    borderColor: '#cbd5e1',
                    borderRadius: '8px',
                    height: 32,
                    px: 1.5,
                    '&:hover': { borderColor: '#94a3b8', bgcolor: '#f8fafc' },
                  }}
                >
                  Clear All
                </Button>
              </Box>
            </Box>

            {/* Filter fields */}
            <Box sx={{ px: { xs: 1.5, md: 2 }, py: 2, borderBottom: '1px solid #e2e8f0', bgcolor: '#fafbfc' }}>
              <Box sx={SALES_FILTER_GRID}>
                <Box sx={{ gridColumn: { xs: '1', md: 'span 2' } }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Search Sales"
                    placeholder="ID, Customer, Reference, or Amount..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ color: '#94a3b8', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    }}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <Autocomplete
                    fullWidth
                    size="small"
                    options={customers.filter(customer => isCustomerAccount(customer, customerCategories))}
                    getOptionLabel={(option) => option.cus_name || ''}
                    filterOptions={filterSaleCustomers}
                    value={customers.find(c => c.cus_id.toString() === filterCustomer) || null}
                    onChange={(event, newValue) => {
                      setFilterCustomer(newValue ? newValue.cus_id.toString() : '');
                    }}
                    autoSelect
                    autoHighlight
                    openOnFocus
                    selectOnFocus
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Customer"
                        placeholder="All Customers"
                        onFocus={(e) => e.target.select()}
                        sx={SALES_FILTER_FIELD_SX}
                      />
                    )}
                  />
                </Box>

                <Box>
                  <FormControl fullWidth size="small" sx={SALES_FILTER_FIELD_SX}>
                    <InputLabel>Bill Type</InputLabel>
                    <Select
                      value={filterBillType}
                      onChange={(e) => setFilterBillType(e.target.value)}
                      label="Bill Type"
                    >
                      <MenuItem value="">All Types</MenuItem>
                      <MenuItem value="BILL">Bill</MenuItem>
                      <MenuItem value="QUOTATION">Quotation</MenuItem>
                      <MenuItem value="SALE_RETURN">Sale Return</MenuItem>
                    </Select>
                  </FormControl>
                </Box>

                <Box>
                  <Autocomplete
                    fullWidth
                    size="small"
                    options={stores}
                    getOptionLabel={(option) => option.store_name || ''}
                    value={stores.find(s => s.storeid.toString() === filterStore) || null}
                    onChange={(event, newValue) => setFilterStore(newValue ? newValue.storeid.toString() : '')}
                    autoSelect
                    autoHighlight
                    openOnFocus
                    selectOnFocus
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Store"
                        placeholder="All Stores"
                        onFocus={(e) => e.target.select()}
                        sx={SALES_FILTER_FIELD_SX}
                      />
                    )}
                  />
                </Box>

                <Box>
                  <DateFilterInput
                    fullWidth
                    size="small"
                    label="From Date"
                    value={dateFrom}
                    onChange={(val) => setDateFrom(val)}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <DateFilterInput
                    fullWidth
                    size="small"
                    label="To Date"
                    value={dateTo}
                    onChange={(val) => setDateTo(val)}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <TextField
                    fullWidth
                    size="small"
                    label="Amount"
                    type="number"
                    placeholder="e.g. 5000"
                    value={filterAmount}
                    onChange={(e) => setFilterAmount(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <TextField
                    fullWidth
                    size="small"
                    label="Min Amount"
                    type="number"
                    placeholder="e.g. 1000"
                    value={filterMinAmount}
                    onChange={(e) => setFilterMinAmount(e.target.value)}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <TextField
                    fullWidth
                    size="small"
                    label="Max Amount"
                    type="number"
                    placeholder="e.g. 50000"
                    value={filterMaxAmount}
                    onChange={(e) => setFilterMaxAmount(e.target.value)}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <FormControl fullWidth size="small" sx={SALES_FILTER_FIELD_SX}>
                    <InputLabel>Payment Type</InputLabel>
                    <Select
                      value={filterPaymentType}
                      onChange={(e) => setFilterPaymentType(e.target.value)}
                      label="Payment Type"
                    >
                      <MenuItem value="">All Types</MenuItem>
                      <MenuItem value="CASH">Cash</MenuItem>
                      <MenuItem value="BANK">Bank</MenuItem>
                    </Select>
                  </FormControl>
                </Box>

                <Box>
                  <FormControl fullWidth size="small" sx={SALES_FILTER_FIELD_SX}>
                    <InputLabel>Balance Status</InputLabel>
                    <Select
                      value={filterBalanceStatus}
                      onChange={(e) => setFilterBalanceStatus(e.target.value)}
                      label="Balance Status"
                    >
                      <MenuItem value="">All</MenuItem>
                      <MenuItem value="with_balance">With Balance</MenuItem>
                      <MenuItem value="without_balance">Without Balance</MenuItem>
                      <MenuItem value="overpaid">Overpaid</MenuItem>
                    </Select>
                  </FormControl>
                </Box>

                <Box>
                  <TextField
                    fullWidth
                    size="small"
                    label="Search by Item"
                    placeholder="Product name..."
                    value={filterItem}
                    onChange={(e) => setFilterItem(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ color: '#94a3b8', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    }}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <TextField
                    fullWidth
                    size="small"
                    label="Search by Quantity"
                    placeholder="e.g. 5 or 2.5"
                    value={filterQuantity}
                    onChange={(e) => setFilterQuantity(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ inputMode: 'decimal' }}
                    InputProps={{
                      endAdornment: filterQuantity ? (
                        <InputAdornment position="end">
                          <Button
                            size="small"
                            onClick={() => setFilterQuantity('')}
                            sx={{
                              color: '#dc2626',
                              fontWeight: 700,
                              fontSize: '0.75rem',
                              textTransform: 'none',
                              minWidth: 'auto',
                              p: '2px 6px',
                              lineHeight: 1,
                              '&:hover': {
                                bgcolor: '#fef2f2',
                                color: '#b91c1c'
                              }
                            }}
                          >
                            Clear
                          </Button>
                        </InputAdornment>
                      ) : null,
                    }}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <TextField
                    fullWidth
                    size="small"
                    label="Search by Notes"
                    placeholder="Reference or notes..."
                    value={filterNotes}
                    onChange={(e) => setFilterNotes(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    InputProps={{
                      startAdornment: (
                        <InputAdornment position="start">
                          <SearchIcon sx={{ color: '#94a3b8', fontSize: 20 }} />
                        </InputAdornment>
                      ),
                    }}
                    sx={SALES_FILTER_FIELD_SX}
                  />
                </Box>

                <Box>
                  <Autocomplete
                    fullWidth
                    size="small"
                    options={[
                      { value: 'created_at-desc', label: 'Newest First' },
                      { value: 'created_at-asc', label: 'Oldest First' },
                      { value: 'customer-asc', label: 'Customer A-Z' },
                      { value: 'customer-desc', label: 'Customer Z-A' },
                      { value: 'total_amount-desc', label: 'Amount High-Low' },
                      { value: 'total_amount-asc', label: 'Amount Low-High' },
                    ]}
                    getOptionLabel={(option) => option.label}
                    value={{ value: `${sortBy}-${sortOrder}`, label: getSortLabel(`${sortBy}-${sortOrder}`) }}
                    onChange={(event, newValue) => {
                      if (newValue) {
                        const [field, order] = newValue.value.split('-');
                        setSortBy(field);
                        setSortOrder(order);
                      }
                    }}
                    autoSelect
                    autoHighlight
                    openOnFocus
                    selectOnFocus
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        label="Sort By"
                        placeholder="Select..."
                        onFocus={(e) => e.target.select()}
                        sx={SALES_FILTER_FIELD_SX}
                      />
                    )}
                  />
                </Box>
              </Box>
            </Box>

            {/* Sales list header */}
            <Box sx={{
              px: { xs: 1.5, md: 2 },
              py: 1.25,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid #cbd5e1',
              bgcolor: '#f1f5f9',
              flexWrap: 'wrap',
              gap: 1,
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <Typography sx={{ fontWeight: 700, color: '#1e293b', fontSize: '0.875rem' }}>
                  Sales List
                </Typography>
                <Chip
                  label={listTotal === 0 ? '0 sales' : `Page ${listPage} of ${Math.max(1, Math.ceil(listTotal / listPageSize))}`}
                  size="small"
                  color="primary"
                  variant="outlined"
                  sx={{ height: 22, fontSize: '0.72rem', fontWeight: 600 }}
                />
              </Box>

              <Typography sx={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 600 }}>
                {listTotal === 0
                  ? '0 rows'
                  : `Showing ${((listPage - 1) * listPageSize) + 1}–${Math.min(listPage * listPageSize, listTotal)} of ${listTotal.toLocaleString()} sales`}
              </Typography>
            </Box>
            <TableContainer
              ref={tableContainerRef}
              sx={{ overflowX: 'auto', maxWidth: '100%', bgcolor: '#fff', maxHeight: 'calc(100vh - 320px)' }}
            >
              <Table stickyHeader sx={SALES_EXCEL_TABLE_SX}>
                <TableHead>
                  <TableRow>
                    {[
                      { label: 'Sale ID', align: 'left' },
                      { label: 'Customer', align: 'left' },
                      { label: 'Items & Qty', align: 'left' },
                      { label: 'Reference', align: 'left' },
                      { label: 'Total', align: 'right' },
                      { label: 'Discount', align: 'right' },
                      { label: 'Shipping', align: 'right' },
                      { label: 'Payment', align: 'right' },
                      { label: 'Balance', align: 'right' },
                      { label: 'Bill Type', align: 'center' },
                      { label: 'Date', align: 'center' },
                      { label: 'Actions', align: 'center' },
                    ].map((col) => (
                      <TableCell key={col.label} align={col.align} sx={SALES_EXCEL_HEAD_SX}>
                        {col.label}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {listLoading && filteredSales.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={12} align="center" sx={{ py: 6, border: '1px solid #cbd5e1' }}>
                        <CircularProgress size={36} />
                        <Typography sx={{ fontWeight: 600, color: '#64748b', fontSize: '0.875rem', mt: 1.5 }}>
                          Loading sales…
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : filteredSales.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={12} align="center" sx={{ py: 6, border: '1px solid #cbd5e1' }}>
                        <ShoppingCartIcon sx={{ fontSize: 48, color: '#cbd5e1', mb: 1 }} />
                        <Typography sx={{ fontWeight: 600, color: '#64748b', fontSize: '0.875rem' }}>
                          {sales.length === 0 ? 'No sales found' : 'No sales match your filters'}
                        </Typography>
                        <Typography sx={{ fontSize: '0.8125rem', color: '#94a3b8', mt: 0.5 }}>
                          {sales.length === 0 ? 'Create your first sale to get started.' : 'Try adjusting your filter criteria.'}
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : (
                    filteredSales.map((sale, rowIndex) => {
                      const balance = parseFloat(sale.total_amount || 0) - parseFloat(sale.payment || 0);
                      return (
                        <TableRow
                          key={sale.sale_id}
                          onClick={() => handleOpenCustomerLedger(sale)}
                          sx={{
                            bgcolor: rowIndex % 2 === 0 ? '#ffffff' : '#f8fafc',
                            '&:hover': { bgcolor: '#eff6ff' },
                            cursor: 'pointer',
                          }}
                        >
                          <TableCell sx={{ fontWeight: 700, color: BRAND.primary.blue, whiteSpace: 'nowrap' }}>
                            {sale.is_return ? `#SR-${sale.return_id}` : `#${sale.sale_id}`}
                          </TableCell>
                          <TableCell sx={{ fontWeight: 500, maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sale.customer?.cus_name || 'N/A'}
                          </TableCell>
                          <TableCell sx={{ minWidth: 180, maxWidth: 280, verticalAlign: 'top', py: 0.75 }}>
                            {renderSaleLineItemsCell(sale)}
                          </TableCell>
                          <TableCell sx={{ color: '#64748b', maxWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {sale.reference || '—'}
                          </TableCell>
                          <TableCell sx={{ ...SALES_NUM_CELL_SX, fontWeight: 700, color: '#1e293b' }}>
                            {fmtAmt(sale.total_amount)}
                          </TableCell>
                          <TableCell sx={SALES_NUM_CELL_SX}>{fmtAmt(sale.discount)}</TableCell>
                          <TableCell sx={SALES_NUM_CELL_SX}>{fmtAmt(sale.shipping_amount)}</TableCell>
                          <TableCell sx={{ ...SALES_NUM_CELL_SX, fontWeight: 600, color: BRAND.text.green }}>
                            {fmtAmt(sale.payment)}
                          </TableCell>
                          <TableCell sx={{
                            ...SALES_NUM_CELL_SX,
                            fontWeight: 700,
                            color: balance > 0 ? BRAND.primary.pink : balance < 0 ? BRAND.text.green : '#64748b',
                          }}>
                            {fmtAmt(balance)}
                          </TableCell>
                          <TableCell align="center">
                            <Chip
                              label={`${sale.bill_type || 'BILL'}${
                                Number(sale.is_direct_tempered) === 1 || sale.reference?.includes('[Direct Tempered]')
                                  ? ' • DIRECT TEMPERED'
                                  : sale.reference?.includes('[Whole sale]')
                                    ? ' • WHOLESALE'
                                    : sale.reference?.includes('[Retail]')
                                      ? ' • RETAIL'
                                      : ''
                              }`}
                              size="small"
                              sx={{
                                height: 22,
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                borderRadius: '4px',
                                ...getBillTypeChipSx(sale.bill_type),
                              }}
                            />
                          </TableCell>
                          <TableCell align="center" sx={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                            {formatDatePK(sale?.created_at) || '—'}
                          </TableCell>
                          <TableCell align="center" sx={{ p: 0.4, whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                            <Stack direction="row" spacing={0} justifyContent="center" flexWrap="nowrap">
                              <Tooltip title="View Details">
                                <IconButton size="small" color="primary" onClick={() => handleViewBill(sale)} sx={{ p: 0.4 }}>
                                  <VisibilityIcon sx={{ fontSize: 17 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Edit Sale">
                                <IconButton size="small" sx={{ color: '#f59e0b', p: 0.4 }} onClick={() => handleEdit(sale)}>
                                  <EditIcon sx={{ fontSize: 17 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Customer Ledger">
                                <IconButton
                                  size="small"
                                  sx={{ color: BRAND.supporting.cyan, p: 0.4 }}
                                  onClick={(e) => handleOpenCustomerLedger(sale, e)}
                                >
                                  <ListAltIcon sx={{ fontSize: 17 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Print A5 Invoice">
                                <IconButton
                                  size="small"
                                  color="primary"
                                  sx={{ p: 0.4 }}
                                  onClick={async () => {
                                    const fullBill = await resolveBillForActions(sale);
                                    setCurrentBillData(fullBill || sale);
                                    setReceiptDialogOpen(true);
                                  }}
                                >
                                  <PrintIcon sx={{ fontSize: 17 }} />
                                </IconButton>
                              </Tooltip>
                              <Tooltip title="Return Sale">
                                <IconButton
                                  size="small"
                                  sx={{ color: BRAND.primary.pink, p: 0.4 }}
                                  onClick={() => {
                                    setCurrentView('create');
                                    setBillType('SALE_RETURN');
                                    handleLoadSaleForReturnMain(sale);
                                  }}
                                >
                                  <TrendingDownIcon sx={{ fontSize: 17 }} />
                                </IconButton>
                              </Tooltip>
                            </Stack>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}

                </TableBody>
              </Table>
            </TableContainer>
            <Box sx={{
              borderTop: '1px solid #e2e8f0',
              px: { xs: 1.5, md: 2 },
              py: 1.5,
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 1.5,
              bgcolor: '#f8fafc',
            }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap' }}>
                <FormControl variant="outlined" size="small" sx={{ minWidth: 140 }}>
                  <InputLabel id="sales-rows-per-page-label">Rows per page</InputLabel>
                  <Select
                    labelId="sales-rows-per-page-label"
                    value={listPageSize}
                    onChange={(e) => {
                      const newSize = parseInt(e.target.value, 10);
                      setListPageSize(newSize);
                      setListPage(1);
                    }}
                    label="Rows per page"
                  >
                    <MenuItem value={10}>10 per page</MenuItem>
                    <MenuItem value={25}>25 per page</MenuItem>
                    <MenuItem value={50}>50 per page</MenuItem>
                    <MenuItem value={100}>100 per page</MenuItem>
                    <MenuItem value={200}>200 per page</MenuItem>
                  </Select>
                </FormControl>
                <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 600, fontSize: '0.8rem' }}>
                  {listTotal === 0
                    ? '0 sales'
                    : `Showing ${((listPage - 1) * listPageSize) + 1}–${Math.min(listPage * listPageSize, listTotal)} of ${listTotal.toLocaleString()} sales`}
                </Typography>
              </Box>

              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
                  <Typography variant="body2" color="text.secondary" sx={{ fontSize: '0.78rem', fontWeight: 500 }}>
                    Go to:
                  </Typography>
                  <TextField
                    size="small"
                    type="number"
                    value={jumpToPage}
                    onChange={(e) => setJumpToPage(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        const pageNum = parseInt(jumpToPage, 10);
                        if (!isNaN(pageNum) && pageNum >= 1) {
                          handlePageChange(pageNum);
                          setJumpToPage('');
                        }
                      }
                    }}
                    placeholder={`1-${Math.max(1, Math.ceil(listTotal / listPageSize))}`}
                    sx={{
                      width: 75,
                      '& .MuiInputBase-input': { py: 0.5, px: 1, fontSize: '0.8rem', textAlign: 'center' }
                    }}
                    inputProps={{ min: 1, max: Math.max(1, Math.ceil(listTotal / listPageSize)) }}
                  />
                  <Button
                    size="small"
                    variant="outlined"
                    disabled={!jumpToPage || isNaN(parseInt(jumpToPage, 10)) || parseInt(jumpToPage, 10) < 1}
                    onClick={() => {
                      const pageNum = parseInt(jumpToPage, 10);
                      if (!isNaN(pageNum) && pageNum >= 1) {
                        handlePageChange(pageNum);
                        setJumpToPage('');
                      }
                    }}
                    sx={{ minWidth: 40, px: 1, py: 0.5, fontSize: '0.75rem', textTransform: 'none' }}
                  >
                    Go
                  </Button>
                </Box>

                <Pagination
                  count={Math.max(1, Math.ceil(listTotal / listPageSize))}
                  page={listPage}
                  onChange={(_, value) => handlePageChange(value)}
                  color="primary"
                  showFirstButton
                  showLastButton
                  siblingCount={1}
                  boundaryCount={1}
                  disabled={listLoading}
                />
              </Box>
            </Box>
          </Card>
        </Stack>
      </Container>


    </DashboardLayout>
  );

  return (
    <>
      {currentView === 'list' ? renderSalesListView() : renderSalesCreateView()}

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={handleSnackbarClose}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
      >
        <Alert
          onClose={handleSnackbarClose}
          severity={snackbar.severity}
          variant="filled"
          sx={{ width: '100%' }}
        >
          {snackbar.message}
        </Alert>
      </Snackbar>

      {/* Printable Bill Content - Hidden but accessible for printing */}
      {
        currentBillData && (
          <Box sx={{ position: 'absolute', left: '-9999px', top: '-9999px', width: '21cm', overflow: 'hidden' }}>
            {/* A4 Printable Container */}
            <Box id="printable-invoice-a4" sx={{ width: '100%', bgcolor: '#ffffff' }}>
              <CommercialInvoiceReceipt bill={currentBillData} copyType={activeReceiptCopy} />
            </Box>
            {/* Dedicated WhatsApp Customer Copy Capture Container */}
            <Box id="whatsapp-invoice-render" sx={{ width: '800px', bgcolor: '#ffffff', p: 2 }}>
              <CommercialInvoiceReceipt bill={currentBillData} copyType="CUSTOMER" />
            </Box>

          </Box>
        )
      }

      {/* Receipt Dialog */}
      <Dialog
        open={receiptDialogOpen}
        onClose={() => setReceiptDialogOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            bgcolor: 'white',
            borderRadius: 2
          }
        }}
      >
        <DialogTitle sx={{ bgcolor: '#2e7d32', color: 'white', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="h6" component="span" sx={{ fontWeight: 'bold' }}>
            {currentBillData?.is_return ? 'Sale Return Invoice' : 'Commercial Invoice'} - {getBillDisplayNo(currentBillData)}
          </Typography>
          <IconButton
            onClick={() => setReceiptDialogOpen(false)}
            size="small"
            sx={{ color: 'white', '&:hover': { bgcolor: 'rgba(255,255,255,0.1)' } }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 0, bgcolor: 'white' }}>
          {currentBillData && (
            <>
              {/* Off-screen: WhatsApp image = receipt-style summary (no product line list) */}
              <Box
                id="receipt-whatsapp-capture"
                aria-hidden
                sx={{
                  // Kept off-screen; capture uses clone to document.body in handleSendWhatsApp.
                  position: 'fixed',
                  left: '-10000px',
                  top: 0,
                  width: '80mm',
                  minWidth: 302,
                  maxWidth: 360,
                  bgcolor: '#ffffff',
                  p: 1.25,
                  fontFamily: 'Arial, sans-serif',
                  boxSizing: 'border-box',
                  color: '#000',
                  fontWeight: 'bold',
                  '& *': { fontWeight: 'bold !important', color: '#000 !important' }
                }}
              >
                <Box sx={{ textAlign: 'center', pb: 1, borderBottom: '1px solid #000' }}>
                  <Typography sx={{ fontSize: '16px', fontWeight: 900, color: '#000', mb: 0.1, letterSpacing: '0.02em' }}>
                    ZAIN TRADERS
                  </Typography>
                  <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 0.25 }}>
                    Mandi Bahauddin
                  </Typography>
                  <Typography className="nastaliq-text" sx={{ fontSize: '15px', fontWeight: 'bold', fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", "Urdu Typesetting", serif !important', color: '#000', direction: 'rtl', mb: 0.25 }}>
                    {COMPANY.nameUr || 'زین ٹریڈرز منڈی بہاؤالدین'}
                  </Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold', color: '#334155' }}>
                    {COMPANY.address || 'Phalia Road , Near Aljannat Petrol pump M.B.Din.'}
                  </Typography>
                  <Typography className="invoice-store-phone" sx={{ fontSize: '13px', fontWeight: 'bold' }}>{INVOICE_STORE_PHONE_LINE.replace('Ph:- ', 'Ph: ')}</Typography>
                  <Typography
                    sx={{
                      mt: 0.5,
                      fontSize: '11px',
                      fontWeight: 'bold',
                      color: currentBillData?.is_return ? '#c62828' : '#000',
                    }}
                  >
                    {currentBillData?.is_return ? 'SALE RETURN' : 'SALE RECEIPT'}
                  </Typography>
                </Box>
                <Box sx={{ py: 1 }}>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Inv#: {getBillDisplayNo(currentBillData)}</Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    {currentBillData?.is_return ? `Return ID: ${currentBillData.return_id}` : `Sale ID: ${currentBillData.sale_id}`}
                  </Typography>
                  {currentBillData?.is_return && currentBillData.sale_id && (
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Sale ID: {currentBillData.sale_id}</Typography>
                  )}
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    Type: {currentBillData.bill_type || 'BILL'}{
                      currentBillData.bill_price_type
                        ? ` (${currentBillData.bill_price_type})`
                        : Number(currentBillData.is_direct_tempered) === 1 || currentBillData.reference?.includes('[Direct Tempered]')
                          ? ' (Direct Tempered)'
                          : currentBillData.reference?.includes('[Whole sale]')
                            ? ' (Whole sale)'
                            : currentBillData.reference?.includes('[Retail]')
                              ? ' (Retail)'
                              : ''
                    }
                  </Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    Date: {formatDatePK(currentBillData?.created_at) || '—'}
                  </Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    Time:{' '}
                    {formatTimePK(currentBillData?.created_at) || '—'}
                  </Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Cust: {currentBillData.customer?.cus_name || 'N/A'}</Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    Phone: {formatCustomerPhoneDisplay(currentBillData.customer)}
                  </Typography>
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    Created By: {getCreatedByName(currentBillData, currentUser)}
                  </Typography>
                </Box>
                <Box
                  sx={{
                    borderTop: '1px dashed #000',
                    borderBottom: '1px dashed #000',
                    py: 0.75,
                    textAlign: 'center',
                  }}
                >
                  <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                    {currentBillData?.is_return ? 'Return lines' : 'Line items'}:{' '}
                    {Array.isArray(currentBillData.sale_details) ? currentBillData.sale_details.length : 0}
                  </Typography>
                </Box>
                <Box sx={{ pt: 1 }}>
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Subtotal</Typography>
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                      {fmtAmt(
                        parseFloat(currentBillData.total_amount || 0) -
                        parseFloat(currentBillData.labour_charges || currentBillData.labour || 0) -
                        parseFloat(currentBillData.shipping_amount || 0) +
                        parseFloat(currentBillData.discount || 0)
                      )}
                    </Typography>
                  </Box>
                  {parseFloat(currentBillData.discount || 0) > 0 && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Discount</Typography>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>{fmtAmt(currentBillData.discount)}</Typography>
                    </Box>
                  )}
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Shipping</Typography>
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>{fmtAmt(currentBillData.shipping_amount)}</Typography>
                  </Box>
                  <Box
                    sx={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      fontWeight: 'bold',
                      borderTop: '1px dashed #000',
                      mt: 0.5,
                      pt: 0.5,
                    }}
                  >
                    <Typography sx={{ fontSize: '11px', fontWeight: 'bold' }}>Grand Total</Typography>
                    <Typography sx={{ fontSize: '11px', fontWeight: 'bold' }}>{fmtAmt(currentBillData.total_amount)}</Typography>
                  </Box>
                  {parseFloat(currentBillData.cash_payment || 0) > 0 && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Cash Payment</Typography>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>{fmtAmt(currentBillData.cash_payment)}</Typography>
                    </Box>
                  )}
                  {parseFloat(currentBillData.bank_payment || 0) > 0 && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                        Bank ({currentBillData.bank_title || 'Bank'})
                      </Typography>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>{fmtAmt(currentBillData.bank_payment)}</Typography>
                    </Box>
                  )}
                  {!isWalkinCustomer(currentBillData?.customer) && currentBillData.previous_balance !== undefined && (
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Prev Balance</Typography>
                      <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>{fmtAmt(Math.abs(parseFloat(currentBillData.previous_balance)))}</Typography>
                    </Box>
                  )}
                  <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>Balance</Typography>
                    <Typography sx={{ fontSize: '10px', fontWeight: 'bold' }}>
                      {fmtAmt(
                        parseFloat(currentBillData.total_amount || 0) - parseFloat(currentBillData.payment || 0)
                      )}
                    </Typography>
                  </Box>
                </Box>
                <Box sx={{ textAlign: 'center', borderTop: '1px solid #000', mt: 1, pt: 1 }}>
                  <Typography sx={{ fontSize: '9px', fontWeight: 'bold' }}>Thank you for your business!</Typography>
                </Box>
              </Box>

              {/* Copy Selector Tabs */}
              <Box sx={{ display: 'flex', justifyContent: 'center', p: 1.5, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0', gap: 1 }} className="no-print">
                <Button
                  size="small"
                  variant={activeReceiptCopy === 'OFFICE' ? 'contained' : 'outlined'}
                  onClick={() => setActiveReceiptCopy('OFFICE')}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.825rem',
                    bgcolor: activeReceiptCopy === 'OFFICE' ? '#1e40af' : 'transparent',
                    borderColor: '#1e40af',
                    color: activeReceiptCopy === 'OFFICE' ? '#fff' : '#1e40af',
                    '&:hover': { bgcolor: activeReceiptCopy === 'OFFICE' ? '#1e3a8a' : 'rgba(30,64,175,0.08)' }
                  }}
                >
                  Office Copy
                </Button>
                <Button
                  size="small"
                  variant={activeReceiptCopy === 'CUSTOMER' ? 'contained' : 'outlined'}
                  onClick={() => setActiveReceiptCopy('CUSTOMER')}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.825rem',
                    bgcolor: activeReceiptCopy === 'CUSTOMER' ? '#047857' : 'transparent',
                    borderColor: '#047857',
                    color: activeReceiptCopy === 'CUSTOMER' ? '#fff' : '#047857',
                    '&:hover': { bgcolor: activeReceiptCopy === 'CUSTOMER' ? '#065f46' : 'rgba(4,120,87,0.08)' }
                  }}
                >
                  Customer Copy
                </Button>
                <Button
                  size="small"
                  variant={activeReceiptCopy === 'CUTTER' ? 'contained' : 'outlined'}
                  onClick={() => setActiveReceiptCopy('CUTTER')}
                  sx={{
                    textTransform: 'none',
                    fontWeight: 700,
                    fontSize: '0.825rem',
                    bgcolor: activeReceiptCopy === 'CUTTER' ? '#b45309' : 'transparent',
                    borderColor: '#b45309',
                    color: activeReceiptCopy === 'CUTTER' ? '#fff' : '#b45309',
                    '&:hover': { bgcolor: activeReceiptCopy === 'CUTTER' ? '#92400e' : 'rgba(180,83,9,0.08)' }
                  }}
                >
                  Cutter Copy
                </Button>
              </Box>

              <Box id="receipt-preview" className="thermal-receipt" sx={{ width: '100%', bgcolor: 'white', p: { xs: 1, sm: 2 }, color: '#000' }}>
                <CommercialInvoiceReceipt bill={currentBillData} copyType={activeReceiptCopy} />
              </Box>
            </>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2.5, bgcolor: 'grey.50', borderTop: '1px solid #e0e0e0', flexWrap: 'wrap', gap: 1 }} className="no-print">
          <Button
            onClick={() => setReceiptDialogOpen(false)}
            variant="outlined"
            sx={{ minWidth: 90 }}
          >
            Close
          </Button>
          {getLinkedOriginalSaleId(currentBillData) && (
            <Button
              variant="outlined"
              color="secondary"
              startIcon={<VisibilityIcon />}
              onClick={() => handleViewOriginalSaleFromReturn(currentBillData)}
              sx={{ minWidth: 140, textTransform: 'none', fontWeight: 600 }}
            >
              Original invoice
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={isSendingWhatsApp ? <CircularProgress size={16} sx={{ color: 'white' }} /> : <WhatsAppIcon />}
            sx={{
              minWidth: 150,
              bgcolor: '#25D366',
              '&:hover': { bgcolor: '#1ebe5d' },
              color: 'white',
              fontWeight: 700,
              textTransform: 'none',
              boxShadow: '0 2px 8px rgba(37,211,102,0.35)',
            }}
            onClick={() => handleSendWhatsApp(currentBillData, null, 'receipt-preview')}
            disabled={isSendingWhatsApp}
            title="Send customer invoice directly to WhatsApp via Green API"
          >
            {isSendingWhatsApp ? 'Sending WhatsApp...' : 'Send WhatsApp'}
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            sx={{
              minWidth: 155,
              bgcolor: '#1e40af',
              '&:hover': { bgcolor: '#1e3a8a' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={() => handlePrintCopy('OFFICE', true, currentBillData)}
          >
            Print Office Copy
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            sx={{
              minWidth: 170,
              bgcolor: '#047857',
              '&:hover': { bgcolor: '#065f46' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={() => handlePrintCopy('CUSTOMER', true, currentBillData)}
          >
            Print Customer Copy
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            sx={{
              minWidth: 155,
              bgcolor: '#b45309',
              '&:hover': { bgcolor: '#92400e' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={() => handlePrintCopy('CUTTER', true, currentBillData)}
          >
            Print Cutter Copy
          </Button>
          <Button
            variant="outlined"
            startIcon={<PictureAsPdfIcon />}
            sx={{
              minWidth: 120,
              borderColor: '#64748b',
              color: '#334155',
              fontWeight: 700,
              '&:hover': { bgcolor: '#f1f5f9', borderColor: '#334155' }
            }}
            onClick={() => {
              const preview = document.getElementById('receipt-preview');
              if (preview) {
                downloadReceiptPdf({
                  element: preview,
                  fileName: `Invoice-${currentBillData?.sale_id || 'sale'}-${activeReceiptCopy}.pdf`,
                });
              }
            }}
          >
            PDF Report
          </Button>
          <Button
            variant="contained"
            startIcon={<QrCode2Icon />}
            sx={{
              minWidth: 140,
              bgcolor: '#7c3aed',
              '&:hover': { bgcolor: '#6d28d9' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={async () => {
              if (currentBillData) {
                await printDirectBillLabels({ bill: currentBillData });
              }
            }}
          >
            Print Labels
          </Button>
        </DialogActions>
      </Dialog>

      {/* Load Order Dialog */}
      <Dialog
        open={loadOrderDialogOpen}
        onClose={() => setLoadOrderDialogOpen(false)}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: { borderRadius: 3 }
        }}
      >
        <DialogTitle sx={{
          background: 'linear-gradient(45deg, #1976d2 30%, #2196f3 90%)',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <ListAltIcon sx={{ mr: 2 }} />
            <Box>
              <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
                Load Order
              </Typography>
              <Typography variant="caption" sx={{ opacity: 0.9 }}>
                Select an order to load into the bill
              </Typography>
            </Box>
          </Box>
          <IconButton onClick={() => setLoadOrderDialogOpen(false)} sx={{ color: 'white' }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 2 }}>
          <Box sx={{ mb: 2 }}>
            <TextField
              fullWidth
              size="small"
              placeholder="Search by customer name, order ID, or order number..."
              value={orderSearchTerm}
              onChange={(e) => setOrderSearchTerm(e.target.value)}
              InputProps={{
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              }}
            />
          </Box>
          <TableContainer component={Paper} variant="outlined" sx={{ maxHeight: 400 }}>
            <Table stickyHeader size="small">
              <TableHead>
                <TableRow>
                  <TableCell>Order ID</TableCell>
                  <TableCell>Order Number</TableCell>
                  <TableCell>Customer</TableCell>
                  <TableCell>Date</TableCell>
                  <TableCell align="right">Amount</TableCell>
                  <TableCell align="center">Action</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {loadOrderListLoading ? (
                  <TableRow>
                    <TableCell colSpan={6} align="center" sx={{ py: 4 }}>
                      <CircularProgress size={28} />
                    </TableCell>
                  </TableRow>
                ) : (
                  <>
                    {loadOrderList
                      .filter(sale => {
                        if (!orderSearchTerm) return true;

                        const searchLower = orderSearchTerm.toLowerCase();
                        const orderNo = getBillDisplayNo(sale);
                        const matchesName = sale.customer?.cus_name?.toLowerCase().includes(searchLower);
                        const matchesId = sale.sale_id?.toString().includes(searchLower);
                        const matchesOrderNo =
                          String(sale.bill_number || '').includes(searchLower) ||
                          orderNo.toLowerCase().includes(searchLower);

                        return matchesName || matchesId || matchesOrderNo;
                      })
                      .map((sale) => (
                        <TableRow key={sale.sale_id} hover>
                          <TableCell>{sale.sale_id}</TableCell>
                          <TableCell sx={{ fontWeight: 700 }}>
                            {getBillDisplayNo(sale) || '—'}
                          </TableCell>
                          <TableCell>{sale.customer?.cus_name || 'N/A'}</TableCell>
                          <TableCell>{formatDatePK(sale?.created_at) || '—'}</TableCell>
                          <TableCell align="right">{parseFloat(sale.total_amount || 0).toFixed(0)}</TableCell>
                          <TableCell align="center">
                            <Button
                              size="small"
                              variant="contained"
                              onClick={() => handleLoadOrder(sale)}
                              startIcon={<ShoppingCartIcon />}
                            >
                              Load
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    {!loadOrderListLoading && loadOrderList.filter(sale => {
                      if (!orderSearchTerm) return true;

                      const searchLower = orderSearchTerm.toLowerCase();
                      const orderNo = getBillDisplayNo(sale);
                      const matchesName = sale.customer?.cus_name?.toLowerCase().includes(searchLower);
                      const matchesId = sale.sale_id?.toString().includes(searchLower);
                      const matchesOrderNo =
                        String(sale.bill_number || '').includes(searchLower) ||
                        orderNo.toLowerCase().includes(searchLower);

                      return matchesName || matchesId || matchesOrderNo;
                    }).length === 0 && (
                        <TableRow>
                          <TableCell colSpan={6} align="center" sx={{ py: 3 }}>
                            {orderSearchTerm ? 'No matching orders found' : 'No orders found'}
                          </TableCell>
                        </TableRow>
                      )}
                  </>
                )}
              </TableBody>
            </Table>
          </TableContainer>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setLoadOrderDialogOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>

      {/* Customer Creation Popup */}
      <Dialog
        open={customerPopupOpen}
        disableAutoFocus
        onClose={handleCloseCustomerPopup}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: '16px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            overflow: 'hidden',
          }
        }}
      >
        <DialogTitle sx={{
          background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
          color: 'white',
          px: 3, py: 2.2,
          display: 'flex',
          alignItems: 'center',
          justify: 'space-between'
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Avatar sx={{
              bgcolor: 'rgba(255,255,255,0.2)',
              width: 40, height: 40,
              backdropFilter: 'blur(4px)',
              boxShadow: '0 4px 12px rgba(0,0,0,0.15)'
            }}>
              <PersonIcon sx={{ fontSize: 22, color: '#fff' }} />
            </Avatar>
            <Box>
              <Typography variant="h6" sx={{ fontWeight: 800, letterSpacing: '-0.01em', lineHeight: 1.2, fontSize: '1.1rem' }}>
                {editingCustomer ? 'Edit Customer Account' : 'Add New Customer Account'}
              </Typography>
              <Typography variant="caption" sx={{ opacity: 0.85, fontWeight: 500, fontSize: '0.78rem' }}>
                {editingCustomer ? `Editing: ${formSelectedCustomer?.cus_name}` : 'Create a new customer profile and ledger account'}
              </Typography>
            </Box>
          </Box>
          <IconButton
            onClick={handleCloseCustomerPopup}
            sx={{ color: 'white', opacity: 0.85, '&:hover': { opacity: 1, bgcolor: 'rgba(255,255,255,0.15)' } }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 3, bgcolor: '#f8fafc' }}>
          <Box component="form" sx={{ display: 'flex', flexDirection: 'column', gap: 2, mt: 0.5 }}>

            {/* Inline Quick Add Bar */}
            <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start', bgcolor: '#ffffff', p: 1.2, px: 2, borderRadius: '12px', border: '1px solid #e2e8f0', boxShadow: '0 1px 3px rgba(0,0,0,0.03)', gap: 1.5, flexWrap: 'wrap' }}>
              <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', fontSize: '0.8rem', letterSpacing: '0.02em', whiteSpace: 'nowrap' }}>
                ✨ Quick Add:
              </Typography>
              <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', alignItems: 'center' }}>
                <Button size="small" variant="outlined" startIcon={<BusinessIcon />} onClick={() => setShowCustomerCategoryPopup(true)}
                  sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 700, fontSize: '0.75rem', py: 0.4, px: 1.2, bgcolor: '#f0fdf4', borderColor: '#bbf7d0', color: '#166534', '&:hover': { bgcolor: '#dcfce7', borderColor: '#86efac' } }}>
                  + Category
                </Button>
                <Button size="small" variant="outlined" startIcon={<PersonIcon />} onClick={() => setShowCustomerTypePopup(true)}
                  sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 700, fontSize: '0.75rem', py: 0.4, px: 1.2, bgcolor: '#f5f3ff', borderColor: '#ddd6fe', color: '#5b21b6', '&:hover': { bgcolor: '#ede9fe', borderColor: '#c4b5fd' } }}>
                  + Type
                </Button>
                <Button size="small" variant="outlined" startIcon={<MapPinIcon />} onClick={() => setShowCityPopup(true)}
                  sx={{ borderRadius: '8px', textTransform: 'none', fontWeight: 700, fontSize: '0.75rem', py: 0.4, px: 1.2, bgcolor: '#fffbeb', borderColor: '#fde68a', color: '#92400e', '&:hover': { bgcolor: '#fef3c7', borderColor: '#fcd34d' } }}>
                  + City
                </Button>
              </Box>
            </Box>

            {/* Single Form Box */}
            <Box sx={{ p: 2.5, borderRadius: '14px', border: '1px solid #e2e8f0', bgcolor: '#ffffff', boxShadow: '0 1px 4px rgba(0, 0, 0, 0.02)' }}>
              {/* Strict 2-Column CSS Grid Layout */}
              <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 2 }}>
                {/* Row 1 - Account Name & Urdu Name */}
                <TextField
                  fullWidth
                  required
                  inputRef={customerNameInputRef}
                  label="Account Name"
                  name="cus_name"
                  value={newCustomer.cus_name ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_name: e.target.value }))}
                  placeholder="Enter account name"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(79, 70, 229, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#4f46e5', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#e0e7ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <PersonIcon sx={{ fontSize: 16, color: '#4f46e5' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                <TextField
                  fullWidth
                  label="Name in Urdu"
                  name="name_urdu"
                  value={newCustomer.name_urdu ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, name_urdu: e.target.value }))}
                  onFocus={(e) => e.target.select()}
                  placeholder="اردو نام درج کریں"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#9333ea', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(147, 51, 234, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#9333ea', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#f3e8ff', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <TranslateIcon sx={{ fontSize: 16, color: '#9333ea' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                {/* Row 2 - Phone Numbers */}
                <TextField
                  fullWidth
                  required
                  label="Primary Phone"
                  name="cus_phone_no"
                  type="tel"
                  value={newCustomer.cus_phone_no ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_phone_no: e.target.value }))}
                  placeholder="0300-1234567"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(79, 70, 229, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#4f46e5', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <PhoneIcon sx={{ fontSize: 16, color: '#475569' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                <TextField
                  fullWidth
                  label="Secondary Phone"
                  name="cus_phone_no2"
                  type="tel"
                  value={newCustomer.cus_phone_no2 ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_phone_no2: e.target.value }))}
                  onFocus={(e) => e.target.select()}
                  placeholder="Optional secondary phone"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(79, 70, 229, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#4f46e5', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#f8fafc', border: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <PhoneIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                {/* Row 3 - Address & City */}
                <TextField
                  fullWidth
                  required
                  label="Address"
                  name="cus_address"
                  value={newCustomer.cus_address ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_address: e.target.value }))}
                  onFocus={(e) => e.target.select()}
                  placeholder="Enter complete address"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#4f46e5', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(79, 70, 229, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#4f46e5', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <MapPinIcon sx={{ fontSize: 16, color: '#475569' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                <Autocomplete
                  options={cities}
                  getOptionLabel={(option) => option.city_name || ''}
                  filterOptions={createUniversalFilter((o) => [o?.city_name])}
                  value={cities.find(c => c.city_id === newCustomer.city_id) || null}
                  onChange={(event, newValue) => {
                    setNewCustomer(prev => ({
                      ...prev,
                      city_id: newValue ? newValue.city_id : ''
                    }));
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="City"
                      placeholder="Select city"
                      sx={{
                        bgcolor: '#ffffff',
                        borderRadius: '10px',
                        '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                        '& .MuiOutlinedInput-root': {
                          borderRadius: '10px',
                          backgroundColor: '#ffffff',
                          fontSize: '0.9rem',
                          '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                          '&:hover fieldset': { borderColor: '#818cf8' },
                          '&.Mui-focused fieldset': { borderColor: '#d97706', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(217, 119, 6, 0.12)' },
                        },
                        '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#d97706', fontWeight: 700 } }
                      }}
                      InputProps={{
                        ...params.InputProps,
                        startAdornment: (
                          <InputAdornment position="start" sx={{ mr: 0.8 }}>
                            <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#fef3c7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <MapPinIcon sx={{ fontSize: 16, color: '#d97706' }} />
                            </Box>
                          </InputAdornment>
                        ),
                      }}
                    />
                  )}
                />

                {/* Row 4 - Account Category & Account Type */}
                <Autocomplete
                  options={customerCategories.map(category => ({
                    id: category.cus_cat_id,
                    title: category.cus_cat_title
                  }))}
                  getOptionLabel={(option) => option.title || ''}
                  filterOptions={createUniversalFilter((o) => [o?.title])}
                  value={(() => {
                    return customerCategories.find(option => option.cus_cat_id === newCustomer.cus_category)
                      ? { id: newCustomer.cus_category, title: customerCategories.find(option => option.cus_cat_id === newCustomer.cus_category).cus_cat_title }
                      : null;
                  })()}
                  onChange={(event, newValue) => {
                    setNewCustomer(prev => ({
                      ...prev,
                      cus_category: newValue ? newValue.id : ''
                    }));
                  }}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      label="Account Category"
                      required
                      placeholder="Select category"
                      sx={{
                        bgcolor: '#ffffff',
                        borderRadius: '10px',
                        '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                        '& .MuiOutlinedInput-root': {
                          borderRadius: '10px',
                          backgroundColor: '#ffffff',
                          fontSize: '0.9rem',
                          '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                          '&:hover fieldset': { borderColor: '#818cf8' },
                          '&.Mui-focused fieldset': { borderColor: '#059669', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(5, 150, 105, 0.12)' },
                        },
                        '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#059669', fontWeight: 700 } }
                      }}
                      InputProps={{
                        ...params.InputProps,
                        startAdornment: (
                          <InputAdornment position="start" sx={{ mr: 0.8 }}>
                            <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#d1fae5', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <BusinessIcon sx={{ fontSize: 16, color: '#059669' }} />
                            </Box>
                          </InputAdornment>
                        ),
                      }}
                    />
                  )}
                />

                <Autocomplete
                  options={customerTypes.map(type => ({
                    id: type.cus_type_id,
                    title: type.cus_type_title
                  }))}
                  getOptionLabel={(option) => option.title || ''}
                  filterOptions={createUniversalFilter((o) => [o?.title])}
                  value={(() => {
                    return customerTypes.find(option => option.cus_type_id === newCustomer.cus_type)
                      ? { id: newCustomer.cus_type, title: customerTypes.find(option => option.cus_type_id === newCustomer.cus_type).cus_type_title }
                      : null;
                  })()}
                  onChange={(event, newValue) => {
                    setNewCustomer(prev => ({
                      ...prev,
                      cus_type: newValue ? newValue.id : ''
                    }));
                  }}
                  open={customerTypeOpen}
                  onOpen={() => setCustomerTypeOpen(true)}
                  onClose={() => setCustomerTypeOpen(false)}
                  renderInput={(params) => (
                    <TextField
                      {...params}
                      inputRef={customerTypeInputRef}
                      label="Account Type"
                      required
                      placeholder="Select type"
                      sx={{
                        bgcolor: '#ffffff',
                        borderRadius: '10px',
                        '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                        '& .MuiOutlinedInput-root': {
                          borderRadius: '10px',
                          backgroundColor: '#ffffff',
                          fontSize: '0.9rem',
                          '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                          '&:hover fieldset': { borderColor: '#818cf8' },
                          '&.Mui-focused fieldset': { borderColor: '#7c3aed', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(124, 58, 237, 0.12)' },
                        },
                        '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#7c3aed', fontWeight: 700 } }
                      }}
                      InputProps={{
                        ...params.InputProps,
                        startAdornment: (
                          <InputAdornment position="start" sx={{ mr: 0.8 }}>
                            <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#ede9fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                              <PersonIcon sx={{ fontSize: 16, color: '#7c3aed' }} />
                            </Box>
                          </InputAdornment>
                        ),
                      }}
                    />
                  )}
                />

                {/* Row 5 - Opening Balance & Reference */}
                <TextField
                  fullWidth
                  label="Opening Balance"
                  name="cus_balance"
                  type="number"
                  inputProps={{ step: '0.01' }}
                  value={newCustomer.cus_balance ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_balance: e.target.value }))}
                  onFocus={(e) => e.target.select()}
                  placeholder="0 — optional"
                  helperText="Starting balance (PKR)"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#16a34a', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(22, 163, 74, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#16a34a', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#dcfce7', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <AttachMoneyIcon sx={{ fontSize: 16, color: '#16a34a' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                <TextField
                  fullWidth
                  label="Reference"
                  name="cus_reference"
                  value={newCustomer.cus_reference ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_reference: e.target.value }))}
                  placeholder="Enter reference number (e.g. GP#)"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#0284c7', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(2, 132, 199, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#0284c7', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <TagIcon sx={{ fontSize: 16, color: '#0284c7' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                {/* Row 6 - Account Info & Other Information */}
                <TextField
                  fullWidth
                  label="Account Info"
                  name="cus_account_info"
                  value={newCustomer.cus_account_info ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, cus_account_info: e.target.value }))}
                  placeholder="Enter account notes / details"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#2563eb', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(37, 99, 235, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#2563eb', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <InfoIcon sx={{ fontSize: 16, color: '#2563eb' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />

                <TextField
                  fullWidth
                  label="Other Information"
                  name="other"
                  value={newCustomer.other ?? ''}
                  onChange={(e) => setNewCustomer(prev => ({ ...prev, other: e.target.value }))}
                  onFocus={(e) => e.target.select()}
                  placeholder="Enter additional remarks"
                  sx={{
                    bgcolor: '#ffffff',
                    borderRadius: '10px',
                    '& .MuiFormLabel-asterisk': { color: '#ef4444 !important', fontWeight: 700 },
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                      backgroundColor: '#ffffff',
                      fontSize: '0.9rem',
                      '& fieldset': { borderColor: '#cbd5e1', borderWidth: '1.5px' },
                      '&:hover fieldset': { borderColor: '#818cf8' },
                      '&.Mui-focused fieldset': { borderColor: '#475569', borderWidth: '2px', boxShadow: '0 0 0 3.5px rgba(71, 85, 105, 0.12)' },
                    },
                    '& .MuiInputLabel-root': { color: '#64748b', fontWeight: 500, '&.Mui-focused': { color: '#475569', fontWeight: 700 } }
                  }}
                  InputProps={{
                    startAdornment: (
                      <InputAdornment position="start" sx={{ mr: 0.8 }}>
                        <Box sx={{ width: 30, height: 30, borderRadius: '7px', bgcolor: '#f1f5f9', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                          <NotesIcon sx={{ fontSize: 16, color: '#475569' }} />
                        </Box>
                      </InputAdornment>
                    ),
                  }}
                />
              </Box>
            </Box>
          </Box>
        </DialogContent>

        <DialogActions sx={{ px: 3, py: 2.2, bgcolor: '#ffffff', borderTop: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.82rem' }}>
            Fields marked with <span style={{ color: '#ef4444', fontWeight: 700 }}>*</span> are required
          </Typography>
          <Box sx={{ display: 'flex', gap: 1.5 }}>
            <Button onClick={handleCloseCustomerPopup} sx={{ color: '#64748b', fontWeight: 600, px: 3, py: 1, borderRadius: '10px', textTransform: 'none', '&:hover': { bgcolor: '#f1f5f9' } }}>
              Cancel
            </Button>
            <Button
              onClick={handleCreateCustomer}
              variant="contained"
              disabled={isSavingCustomer}
              startIcon={isSavingCustomer ? <CircularProgress size={16} color="inherit" /> : null}
              sx={{
                background: 'linear-gradient(135deg, #4f46e5 0%, #3730a3 100%)',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.9rem',
                textTransform: 'none',
                px: 3.5, py: 1.1,
                borderRadius: '10px',
                boxShadow: '0 4px 14px rgba(79, 70, 229, 0.38)',
                '&:hover': { background: 'linear-gradient(135deg, #4338ca 0%, #312e81 100%)', boxShadow: '0 6px 20px rgba(79, 70, 229, 0.5)' }
              }}
            >
              {isSavingCustomer ? 'Saving...' : (editingCustomer ? 'Save Changes' : 'Create Customer Account')}
            </Button>
          </Box>
        </DialogActions>
      </Dialog>

      {/* Bill View Dialog */}
      <Dialog
        open={viewBillDialog}
        onClose={handleCloseBillDialog}
        maxWidth="lg"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 2,
            boxShadow: '0 8px 32px rgba(0,0,0,0.12)',
            width: '210mm', // A4 width
            maxWidth: '210mm',
            '@media print': {
              width: '210mm',
              maxWidth: '210mm',
              margin: '0 auto'
            }
          }
        }}
      >
        <DialogTitle sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          bgcolor: '#16a34a',
          color: 'white',
          py: 2,
          px: 3
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <ReceiptIcon />
            <Typography variant="h6" component="span" sx={{ fontWeight: 'bold' }}>
              Bill Details - {getBillDisplayNo(selectedBill)}
            </Typography>
          </Box>
          <IconButton
            onClick={handleCloseBillDialog}
            size="small"
            sx={{ color: 'white', '&:hover': { bgcolor: 'rgba(255,255,255,0.1)' } }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 0, bgcolor: 'white' }}>
          {/* Copy Selector Tabs */}
          <Box sx={{ display: 'flex', justifyContent: 'center', p: 1.5, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0', gap: 1 }} className="no-print">
            <Button
              size="small"
              variant={activeReceiptCopy === 'OFFICE' ? 'contained' : 'outlined'}
              onClick={() => setActiveReceiptCopy('OFFICE')}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                fontSize: '0.825rem',
                bgcolor: activeReceiptCopy === 'OFFICE' ? '#1e40af' : 'transparent',
                borderColor: '#1e40af',
                color: activeReceiptCopy === 'OFFICE' ? '#fff' : '#1e40af',
                '&:hover': { bgcolor: activeReceiptCopy === 'OFFICE' ? '#1e3a8a' : 'rgba(30,64,175,0.08)' }
              }}
            >
              Office Copy
            </Button>
            <Button
              size="small"
              variant={activeReceiptCopy === 'CUSTOMER' ? 'contained' : 'outlined'}
              onClick={() => setActiveReceiptCopy('CUSTOMER')}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                fontSize: '0.825rem',
                bgcolor: activeReceiptCopy === 'CUSTOMER' ? '#047857' : 'transparent',
                borderColor: '#047857',
                color: activeReceiptCopy === 'CUSTOMER' ? '#fff' : '#047857',
                '&:hover': { bgcolor: activeReceiptCopy === 'CUSTOMER' ? '#065f46' : 'rgba(4,120,87,0.08)' }
              }}
            >
              Customer Copy
            </Button>
            <Button
              size="small"
              variant={activeReceiptCopy === 'CUTTER' ? 'contained' : 'outlined'}
              onClick={() => setActiveReceiptCopy('CUTTER')}
              sx={{
                textTransform: 'none',
                fontWeight: 700,
                fontSize: '0.825rem',
                bgcolor: activeReceiptCopy === 'CUTTER' ? '#b45309' : 'transparent',
                borderColor: '#b45309',
                color: activeReceiptCopy === 'CUTTER' ? '#fff' : '#b45309',
                '&:hover': { bgcolor: activeReceiptCopy === 'CUTTER' ? '#92400e' : 'rgba(180,83,9,0.08)' }
              }}
            >
              Cutter Copy
            </Button>
          </Box>

          {selectedBill && (
            <Box id="printable-invoice" sx={{ width: '100%', bgcolor: '#ffffff', p: 2 }}>
              <CommercialInvoiceReceipt bill={selectedBill} copyType={activeReceiptCopy} />
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 2.5, bgcolor: 'grey.50', borderTop: '1px solid #e0e0e0', flexWrap: 'wrap', gap: 1 }} className="no-print">
          <Button
            onClick={handleCloseBillDialog}
            variant="outlined"
            sx={{ minWidth: 90 }}
          >
            Close
          </Button>
          {getLinkedOriginalSaleId(selectedBill) && (
            <Button
              variant="outlined"
              color="secondary"
              startIcon={<VisibilityIcon />}
              onClick={() => handleViewOriginalSaleFromReturn(selectedBill)}
              sx={{ minWidth: 140, textTransform: 'none', fontWeight: 600 }}
            >
              Original invoice
            </Button>
          )}
          <Button
            variant="contained"
            startIcon={isSendingWhatsApp ? <CircularProgress size={16} sx={{ color: 'white' }} /> : <WhatsAppIcon />}
            sx={{
              minWidth: 150,
              bgcolor: '#25D366',
              '&:hover': { bgcolor: '#1ebe5d' },
              color: 'white',
              fontWeight: 700,
              textTransform: 'none',
              boxShadow: '0 2px 8px rgba(37,211,102,0.35)',
            }}
            onClick={() => handleSendWhatsApp(selectedBill, null, 'printable-invoice')}
            disabled={isSendingWhatsApp}
            title="Send customer invoice directly to WhatsApp via Green API"
          >
            {isSendingWhatsApp ? 'Sending WhatsApp...' : 'Send WhatsApp'}
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            sx={{
              minWidth: 155,
              bgcolor: '#1e40af',
              '&:hover': { bgcolor: '#1e3a8a' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={() => handlePrintCopy('OFFICE', true, selectedBill)}
          >
            Print Office Copy
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            sx={{
              minWidth: 170,
              bgcolor: '#047857',
              '&:hover': { bgcolor: '#065f46' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={() => handlePrintCopy('CUSTOMER', true, selectedBill)}
          >
            Print Customer Copy
          </Button>
          <Button
            variant="contained"
            startIcon={<PrintIcon />}
            sx={{
              minWidth: 155,
              bgcolor: '#b45309',
              '&:hover': { bgcolor: '#92400e' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={() => handlePrintCopy('CUTTER', true, selectedBill)}
          >
            Print Cutter Copy
          </Button>
          <Button
            variant="outlined"
            startIcon={<PictureAsPdfIcon />}
            sx={{
              minWidth: 120,
              borderColor: '#64748b',
              color: '#334155',
              fontWeight: 700,
              '&:hover': { bgcolor: '#f1f5f9', borderColor: '#334155' }
            }}
            onClick={() => {
              const preview = document.getElementById('printable-invoice') || document.getElementById('receipt-preview');
              if (preview) {
                downloadReceiptPdf({
                  element: preview,
                  fileName: `Invoice-${selectedBill?.sale_id || 'sale'}-${activeReceiptCopy}.pdf`,
                });
              }
            }}
          >
            PDF Report
          </Button>
          <Button
            variant="contained"
            startIcon={<QrCode2Icon />}
            sx={{
              minWidth: 140,
              bgcolor: '#7c3aed',
              '&:hover': { bgcolor: '#6d28d9' },
              color: 'white',
              fontWeight: 700
            }}
            onClick={async () => {
              const b = selectedBill || currentBillData;
              if (b) {
                await printDirectBillLabels({ bill: b });
              }
            }}
          >
            Print Labels
          </Button>
        </DialogActions>
      </Dialog>

      {/* Print Styles */}
      <style jsx global>{`
        @media print {
          body.print-thermal *,
          body.print-a4 *,
          body.print-existing * {
            visibility: hidden !important;
          }

          body.print-thermal .MuiDialog-root,
          body.print-thermal .MuiDialog-container,
          body.print-thermal .MuiBackdrop-root,
          body.print-thermal .dashboard-layout-root,
          body.print-thermal .no-print,
          body.print-a4 .MuiDialog-root,
          body.print-a4 .MuiDialog-container,
          body.print-a4 .MuiBackdrop-root,
          body.print-a4 .dashboard-layout-root,
          body.print-a4 .no-print,
          body.print-existing .MuiDialog-root,
          body.print-existing .MuiDialog-container,
          body.print-existing .MuiBackdrop-root,
          body.print-existing .dashboard-layout-root,
          body.print-existing .no-print {
            display: none !important;
            visibility: hidden !important;
          }

          body.print-thermal #printable-invoice-thermal,
          body.print-thermal #printable-invoice-thermal * {
            visibility: visible !important;
          }

          body.print-thermal #printable-invoice-thermal {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 78mm !important;
            max-width: 78mm !important;
            margin: 0 !important;
            padding: 2mm !important;
            box-sizing: border-box !important;
            z-index: 999999 !important;
            background: #ffffff !important;
            color: #000000 !important;
          }

          /* A4/A5 Print Styling */
          body.print-a4 #printable-invoice-a4,
          body.print-a4 #printable-invoice-a4 *,
          body.print-existing #printable-invoice,
          body.print-existing #printable-invoice * {
            visibility: visible !important;
            height: auto !important;
          }

          body.print-a4 #printable-invoice-a4,
          body.print-existing #printable-invoice {
            display: block !important;
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 142mm !important;
            max-width: 142mm !important;
            margin: 0 auto !important;
            padding: 0 !important;
            z-index: 999999 !important;
            background: #ffffff !important;
            color: #000000 !important;
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }

          body.print-a4 #printable-invoice-a4 *,
          body.print-a4 #printable-invoice *,
          body.print-existing #printable-invoice * {
            print-color-adjust: exact !important;
            -webkit-print-color-adjust: exact !important;
          }

          body.print-a4 #printable-invoice-a4 thead .MuiTableRow-root,
          body.print-a4 #printable-invoice thead .MuiTableRow-root,
          body.print-existing #printable-invoice thead .MuiTableRow-root {
            background-color: #9e9e9e !important;
            color: #000000 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body.print-a4 #printable-invoice-a4 thead .MuiTableCell-root,
          body.print-a4 #printable-invoice thead .MuiTableCell-root,
          body.print-existing #printable-invoice thead .MuiTableCell-root {
            background-color: #9e9e9e !important;
            color: #000000 !important;
            border-right: 1px solid #ffffff !important;
            border-bottom: 1px solid #cbd5e1 !important;
            font-weight: bold !important;
            vertical-align: middle !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body.print-a4 #printable-invoice-a4 .MuiTableBody-root .MuiTableCell-root,
          body.print-a4 #printable-invoice .MuiTableBody-root .MuiTableCell-root,
          body.print-existing #printable-invoice .MuiTableBody-root .MuiTableCell-root {
            color: #000000 !important;
            border-color: #e0e0e0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          body.print-a4 #printable-invoice-a4 .cell-normal,
          body.print-a4 #printable-invoice .cell-normal,
          body.print-existing #printable-invoice .cell-normal,
          .cell-normal {
            font-weight: normal !important;
          }

          body.print-existing {
            @page {
              size: A5 portrait !important;
              margin: 3mm 4mm !important;
            }
            print-color-adjust: exact;
            -webkit-print-color-adjust: exact;
            margin: 0;
            padding: 0;
          }
          
          /* Hide everything by default */
          body.print-existing * {
            visibility: hidden;
          }

          /* Collapse layout container height to prevent blank page generation */
          body.print-existing .dashboard-layout-root {
            height: 0 !important;
            max-height: 0 !important;
            overflow: hidden !important;
            padding: 0 !important;
            margin: 0 !important;
          }
          body.print-existing #printable-invoice,
          body.print-existing #printable-invoice * {
            visibility: visible !important;
          }
          
          /* Position invoice at top */
          body.print-existing #printable-invoice {
            position: absolute;
            left: 0;
            top: 0;
            width: 148mm;
            max-width: 148mm;
            background: white;
            padding: 0;
            margin: 0;
          }
          
          /* Hide dialog backdrop and header/actions */
          body.print-existing .MuiDialogTitle-root,
          body.print-existing .no-print,
          body.print-existing .no-print * {
            visibility: hidden !important;
            display: none !important;
          }

          /* Reset dialog wrapper layout for printing */
          body.print-existing .MuiDialog-root,
          body.print-existing .MuiDialog-container,
          body.print-existing .MuiDialog-paper {
            background: transparent !important;
            box-shadow: none !important;
            overflow: visible !important;
            display: block !important;
            visibility: visible !important;
            position: static !important;
            width: auto !important;
            max-width: none !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          
          /* Show dialog content */
          body.print-existing .MuiDialogContent-root {
            visibility: visible !important;
            display: block !important;
            padding: 0 !important;
            overflow: visible !important;
            height: auto !important;
            max-height: none !important;
            width: 21cm !important;
            max-width: 21cm !important;
          }
          
          /* Table styles for print */
          body.print-existing table {
            page-break-inside: auto;
            border-collapse: collapse;
            width: 100%;
            font-size: 12px;
          }
          
          body.print-existing tr {
            page-break-inside: avoid;
            page-break-after: auto;
          }
          
          body.print-existing thead {
            display: table-header-group;
          }
          
          body.print-existing tbody {
            display: table-row-group;
          }
          
          /* Ensure proper spacing */
          body.print-existing .MuiBox-root {
            page-break-inside: avoid;
          }
          
          /* Remove shadows and rounded corners */
          body.print-existing .MuiPaper-root {
            box-shadow: none !important;
          }
          
          /* Typography adjustments for A4 */
          body.print-existing .MuiTypography-root {
            font-size: 12px !important;
          }
          
          body.print-existing .MuiTypography-h4 {
            font-size: 24px !important;
          }
          
          body.print-existing .MuiTypography-h6 {
            font-size: 16px !important;
          }
          
          body.print-existing .MuiTypography-body2 {
            font-size: 12px !important;
          }

          body.print-a4 .invoice-store-phone,
          body.print-existing .invoice-store-phone {
            visibility: visible !important;
            display: block !important;
            font-size: 14px !important;
            font-weight: 700 !important;
            color: #1e293b !important;
          }
          
          /* Grid and spacing */
          body.print-existing .MuiGrid-container {
            margin: 0 !important;
          }
          
          body.print-existing .MuiGrid-item {
            padding: 8px !important;
          }
        }
      `}</style>

      {/* Sale Return Dialog */}
      <Dialog
        open={returnDialogOpen}
        onClose={handleCloseReturnDialog}
        maxWidth="md"
        fullWidth
      >
        <DialogTitle sx={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          bgcolor: 'error.main',
          color: 'white',
          py: 2,
          px: 3
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            <TrendingDownIcon />
            <Typography variant="h6" component="span">Process Sale Return</Typography>
          </Box>
          <IconButton
            onClick={handleCloseReturnDialog}
            sx={{ color: 'white' }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 3 }}>
          {selectedSaleForReturn && (
            <Box>
              {/* Sale Information */}
              <Card sx={{ mb: 3, bgcolor: 'info.light', p: 2 }}>
                <Typography variant="subtitle1" sx={{ fontWeight: 'bold', mb: 1 }}>
                  Sale Information
                </Typography>
                <Grid container spacing={2}>
                  <Grid item xs={6}>
                    <Typography variant="body2"><strong>Sale ID:</strong> #{selectedSaleForReturn.sale_id}</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2"><strong>Customer:</strong> {selectedSaleForReturn.customer?.cus_name || 'N/A'}</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2"><strong>Total Amount:</strong> {parseFloat(selectedSaleForReturn.total_amount || 0).toFixed(0)}</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2"><strong>Date:</strong> {formatDatePK(selectedSaleForReturn?.created_at) || '—'}</Typography>
                  </Grid>
                  <Grid item xs={6}>
                    <Typography variant="body2"><strong>Bill Type:</strong> {selectedSaleForReturn.bill_type || 'BILL'}</Typography>
                  </Grid>
                </Grid>
              </Card>

              {/* Return Products */}
              <Typography variant="h6" sx={{ mb: 2 }}>Products to Return</Typography>
              <TableContainer component={Paper} variant="outlined" sx={{ mb: 3 }}>
                <Table size="small">
                  <TableHead>
                    <TableRow sx={{ bgcolor: 'grey.200' }}>
                      <TableCell>Product</TableCell>
                      <TableCell align="right">Qty</TableCell>
                      <TableCell align="right">Rate</TableCell>
                      <TableCell align="right">Amount</TableCell>
                      <TableCell align="center">Actions</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {returnFormData.return_details.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={5} align="center">No products selected</TableCell>
                      </TableRow>
                    ) : (
                      returnFormData.return_details.map((detail, index) => {
                        const product = products.find(p => p.pro_id === detail.pro_id);
                        return (
                          <TableRow key={index}>
                            <TableCell>{product?.pro_title || 'N/A'}</TableCell>
                            <TableCell align="right">
                              <TextField
                                type="number"
                                size="small"
                                value={detail.qnty}
                                onChange={(e) => updateReturnDetailQty(index, e.target.value)}
                                sx={{ width: 80 }}
                                inputProps={{ min: 0 }}
                              />
                            </TableCell>
                            <TableCell align="right">{parseFloat(detail.unit_rate || 0).toFixed(2)}</TableCell>
                            <TableCell align="right">{parseFloat(detail.total_amount || 0).toFixed(0)}</TableCell>
                            <TableCell align="center">
                              <IconButton
                                size="small"
                                color="error"
                                onClick={() => removeReturnDetail(index)}
                              >
                                <DeleteIcon fontSize="small" />
                              </IconButton>
                            </TableCell>
                          </TableRow>
                        );
                      })
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Return Form */}
              <Grid container spacing={2}>
                <Grid item xs={12} md={6}>
                  <FormControl fullWidth sx={{ mb: 2 }}>
                    <InputLabel>Bill Type</InputLabel>
                    <Select
                      name="bill_type"
                      value={returnFormData.bill_type}
                      onChange={handleReturnInputChange}
                      label="Bill Type"
                      disabled
                    >
                      <MenuItem value="BILL">Bill</MenuItem>
                      <MenuItem value="QUOTATION">Quotation</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="Reference"
                    name="reference"
                    value={returnFormData.reference}
                    onChange={handleReturnInputChange}
                    sx={{ mb: 2 }}
                  />
                </Grid>
                <Grid item xs={12}>
                  <TextField
                    fullWidth
                    label="Return Reason *"
                    name="reason"
                    value={returnFormData.reason}
                    onChange={handleReturnInputChange}
                    multiline
                    rows={3}
                    required
                    sx={{ mb: 2 }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="Total Amount"
                    value={calculateReturnTotal().toFixed(0)}
                    disabled
                    sx={{ mb: 2 }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="Discount"
                    name="discount"
                    type="number"
                    value={returnFormData.discount}
                    onChange={handleReturnInputChange}
                    sx={{ mb: 2 }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="Net Total"
                    value={calculateReturnNetTotal().toFixed(0)}
                    disabled
                    sx={{ mb: 2 }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <TextField
                    fullWidth
                    label="Refund Amount *"
                    name="payment"
                    type="number"
                    value={returnFormData.payment}
                    onChange={handleReturnInputChange}
                    required
                    sx={{ mb: 2 }}
                  />
                </Grid>
                <Grid item xs={12} md={6}>
                  <FormControl fullWidth sx={{ mb: 2 }}>
                    <InputLabel>Payment Type</InputLabel>
                    <Select
                      name="payment_type"
                      value={returnFormData.payment_type}
                      onChange={handleReturnInputChange}
                      label="Payment Type"
                    >
                      <MenuItem value="CASH">Cash</MenuItem>
                      <MenuItem value="CHEQUE">Cheque</MenuItem>
                      <MenuItem value="BANK">Bank Transfer</MenuItem>
                    </Select>
                  </FormControl>
                </Grid>
              </Grid>
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ p: 3, borderTop: 1, borderColor: 'divider' }}>
          <Button onClick={handleCloseReturnDialog} color="inherit">
            Cancel
          </Button>
          <Button
            onClick={handleSubmitReturn}
            variant="contained"
            color="error"
            disabled={returnFormData.return_details.length === 0 || !returnFormData.reason}
          >
            Process Return
          </Button>
        </DialogActions>
      </Dialog>

      {/* Customer Ledger Dialog */}
      <Dialog
        open={ledgerDialogOpen}
        onClose={() => setLedgerDialogOpen(false)}
        maxWidth="lg"
        fullWidth
        TransitionComponent={Fade}
        TransitionProps={{ timeout: 400 }}
        PaperProps={{
          sx: {
            borderRadius: '20px',
            boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
            overflow: 'hidden',
          }
        }}
      >
        <DialogTitle sx={{
          bgcolor: '#ffffff',
          borderBottom: '1px solid #f1f5f9',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          p: 2.5,
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
            <Avatar sx={{ bgcolor: BRAND.primary.blue, width: 40, height: 40 }}>
              <ListAltIcon />
            </Avatar>
            <Typography variant="h6" sx={{ fontWeight: 800, color: '#1e293b' }}>
              Customer Ledger
            </Typography>
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
            <Button
              size="small"
              variant="outlined"
              startIcon={<PrintIcon />}
              onClick={() => window.print()}
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', fontSize: '0.8125rem', px: 2, py: 0.75, boxShadow: 'none', '&:hover': { boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }, borderColor: '#cbd5e1', color: '#475569' }}
            >
              Print
            </Button>
            <Button
              size="small"
              variant="contained"
              startIcon={<DownloadIcon />}
              sx={{ textTransform: 'none', fontWeight: 700, borderRadius: '10px', fontSize: '0.8125rem', px: 2, py: 0.75, boxShadow: 'none', '&:hover': { boxShadow: '0 4px 12px rgba(0,0,0,0.1)' }, bgcolor: BRAND.primary.blue }}
            >
              Export
            </Button>
            <IconButton
              onClick={() => setLedgerDialogOpen(false)}
              sx={{ color: '#ef4444', ml: 1 }}
            >
              <CloseIcon />
            </IconButton>
          </Box>
        </DialogTitle>

        <DialogContent sx={{ p: 3.5, bgcolor: '#f8fafc' }}>
          {/* Customer Info Card */}
          <Box sx={{
            bgcolor: '#ffffff',
            borderRadius: '16px',
            border: '1px solid #eef1f6',
            p: 2.5,
            mb: 3,
            display: 'flex',
            flexWrap: 'wrap',
            gap: 4,
            alignItems: 'center',
            boxShadow: '0 1px 3px rgba(0,0,0,0.02)'
          }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2, flex: '1 1 250px' }}>
              <Avatar sx={{ bgcolor: BRAND.tint.blue, color: BRAND.primary.blue }}>
                <PersonIcon />
              </Avatar>
              <Box>
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>CUSTOMER NAME</Typography>
                <Typography variant="body1" sx={{ fontWeight: 800, color: '#0f172a' }}>
                  {formSelectedCustomer?.cus_name || 'N/A'}
                </Typography>
              </Box>
            </Box>

            <Box sx={{ flex: '1 1 180px' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <PhoneIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>CONTACT</Typography>
              </Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155' }}>
                {formSelectedCustomer?.cus_phone_no || '—'}
              </Typography>
            </Box>

            <Box sx={{ flex: '1 1 200px' }}>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5 }}>
                <MapPinIcon sx={{ fontSize: 16, color: '#94a3b8' }} />
                <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>ADDRESS</Typography>
              </Box>
              <Typography variant="body2" sx={{ fontWeight: 700, color: '#334155', maxWidth: 250 }}>
                {formSelectedCustomer?.cus_address || '—'}
              </Typography>
            </Box>

            <Divider orientation="vertical" flexItem sx={{ mx: 1, display: { xs: 'none', md: 'block' } }} />

            <Box sx={{ textAlign: { xs: 'left', md: 'right' }, flex: '1 1 150px' }}>
              <Typography variant="caption" sx={{ color: '#64748b', fontWeight: 600 }}>CURRENT BALANCE</Typography>
              <Typography variant="h5" sx={{ fontWeight: 900, color: (formSelectedCustomer?.cus_balance || 0) < 0 ? '#ef4444' : BRAND.primary.blue }}>
                {fmtAmt(formSelectedCustomer?.cus_balance)}
              </Typography>
            </Box>
          </Box>

          {/* Filters and Summary Bar */}
          <Box sx={{
            mb: 3,
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 3
          }}>
            {/* Filters */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              <TextField
                size="small"
                type="date"
                label="From"
                value={ledgerStartDate}
                onChange={(e) => setLedgerStartDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ width: 150, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '8px' } }}
              />
              <TextField
                size="small"
                type="date"
                label="To"
                value={ledgerEndDate}
                onChange={(e) => setLedgerEndDate(e.target.value)}
                InputLabelProps={{ shrink: true }}
                sx={{ width: 150, '& .MuiOutlinedInput-root': { bgcolor: '#fff', borderRadius: '8px' } }}
              />
              <Button
                variant="contained"
                onClick={() => fetchLedgerData(formSelectedCustomer?.cus_id)}
                disabled={ledgerLoading}
                sx={{
                  bgcolor: '#1e293b',
                  '&:hover': { bgcolor: '#0f172a' },
                  height: 40,
                  borderRadius: '8px',
                  textTransform: 'none',
                  fontWeight: 700
                }}
              >
                Update Report
              </Button>
              <TextField
                size="small"
                placeholder="Search description..."
                value={ledgerSearchTerm}
                onChange={(e) => setLedgerSearchTerm(e.target.value)}
                InputProps={{
                  startAdornment: <SearchIcon fontSize="small" sx={{ mr: 1, color: '#94a3b8' }} />,
                  sx: { bgcolor: '#fff', borderRadius: '8px', minWidth: 220 }
                }}
              />
            </Box>

            {/* Summary Text Labels */}
            {ledgerData && (
              <Box sx={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                <Box>
                  <Typography sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '0.05em', mb: 0.25 }}>Opening</Typography>
                  <Typography sx={{ color: '#1e293b', fontWeight: 800, fontSize: '1rem', fontFamily: 'monospace' }}>{fmtAmt(ledgerData.summary.openingBalance)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '0.05em', mb: 0.25 }}>Total Debit</Typography>
                  <Typography sx={{ color: '#ef4444', fontWeight: 800, fontSize: '1rem', fontFamily: 'monospace' }}>{fmtAmt(ledgerData.summary.totalDebit)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '0.05em', mb: 0.25 }}>Total Credit</Typography>
                  <Typography sx={{ color: '#10b981', fontWeight: 800, fontSize: '1rem', fontFamily: 'monospace' }}>{fmtAmt(ledgerData.summary.totalCredit)}</Typography>
                </Box>
                <Box>
                  <Typography sx={{ color: '#64748b', fontWeight: 600, textTransform: 'uppercase', fontSize: '0.7rem', letterSpacing: '0.05em', mb: 0.25 }}>Closing</Typography>
                  <Typography sx={{ color: BRAND.primary.blue, fontWeight: 800, fontSize: '1rem', fontFamily: 'monospace' }}>{fmtAmt(ledgerData.summary.closingBalance)}</Typography>
                </Box>
              </Box>
            )}
          </Box>

          {ledgerData ? (
            <>
              <TableContainer component={Paper} sx={{ borderRadius: '12px', border: '1px solid #e2e8f0', maxHeight: 500, boxShadow: 'none' }}>
                <Table stickyHeader size="small">
                  <TableHead>
                    <TableRow sx={{
                      '& .MuiTableCell-head': {
                        bgcolor: BRAND.primary.blue,
                        color: '#ffffff',
                        fontWeight: 800,
                        fontSize: '0.75rem',
                        letterSpacing: '0.05em',
                        textTransform: 'uppercase',
                        py: 1.75,
                        px: 2,
                        borderRight: '1px solid rgba(255,255,255,0.1)',
                        '&:last-child': { borderRight: 'none' },
                      },
                    }}>
                      <TableCell width="50" align="center">#</TableCell>
                      <TableCell width="120">Date</TableCell>
                      <TableCell width="120">Type</TableCell>
                      <TableCell>Particulars</TableCell>
                      <TableCell width="100">Bill No</TableCell>
                      <TableCell width="120" align="right">Debit (PKR)</TableCell>
                      <TableCell width="120" align="right">Credit (PKR)</TableCell>
                      <TableCell width="130" align="right">Balance (PKR)</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {displayedLedgerEntries.map((entry, idx) => {
                      const isCredit = parseFloat(entry.credit_amount || 0) > 0;
                      const isDebit = parseFloat(entry.debit_amount || 0) > 0 && !isCredit;
                      const serialNo = (ledgerPage - 1) * ledgerRowsPerPage + idx + 1;

                      return (
                        <TableRow key={idx} hover sx={{
                          '& .MuiTableCell-root': { py: 1.5, px: 2, fontSize: '0.8125rem', borderBottom: '1px solid #f1f5f9', color: '#334155', lineHeight: 1.4 },
                          '&:last-child td': { borderBottom: 0 }
                        }}>
                          <TableCell align="center" sx={{ fontWeight: 600, color: '#94a3b8', fontSize: '0.75rem' }}>
                            {serialNo}
                          </TableCell>
                          <TableCell sx={{ color: '#64748b', fontWeight: 500 }}>
                            {formatDatePK(entry?.created_at)}
                          </TableCell>
                          <TableCell>
                            <Chip
                              label={entry.trnx_type}
                              size="small"
                              sx={{
                                fontWeight: 800,
                                fontSize: '0.65rem',
                                height: 20,
                                textTransform: 'uppercase',
                                bgcolor: entry.trnx_type === 'SALE' ? '#eff6ff' :
                                  entry.trnx_type === 'SALE_RETURN' ? '#fff7ed' :
                                    entry.trnx_type === 'PAYMENT' ? '#ecfdf5' : '#f1f5f9',
                                color: entry.trnx_type === 'SALE' ? '#1d4ed8' :
                                  entry.trnx_type === 'SALE_RETURN' ? '#c2410c' :
                                    entry.trnx_type === 'PAYMENT' ? '#047857' : '#64748b',
                                borderRadius: '6px'
                              }}
                            />
                          </TableCell>
                          <TableCell sx={{ maxWidth: 300 }}>
                            <Typography variant="body2" sx={{ fontSize: '0.8rem', color: '#475569', fontWeight: 500 }}>
                              {entry.details || entry.payments?.[0]?.payment_details || '—'}
                            </Typography>
                          </TableCell>
                          <TableCell>
                            {entry.bill_no ? (
                              <Box
                                onClick={() => handleViewLedgerDocument(entry)}
                                sx={{
                                  cursor: 'pointer',
                                  color: BRAND.primary.blue,
                                  fontWeight: 700,
                                  '&:hover': { textDecoration: 'underline' },
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 0.5
                                }}
                              >
                                {entry.bill_no}
                                <VisibilityIcon sx={{ fontSize: 14, opacity: 0.7 }} />
                              </Box>
                            ) : '—'}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: entry.debit_amount > 0 ? '#ef4444' : '#e2e8f0', fontFamily: 'monospace' }}>
                            {entry.debit_amount > 0 ? fmtAmt(entry.debit_amount) : '—'}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 800, color: entry.credit_amount > 0 ? '#10b981' : '#e2e8f0', fontFamily: 'monospace' }}>
                            {entry.credit_amount > 0 ? fmtAmt(entry.credit_amount) : '—'}
                          </TableCell>
                          <TableCell align="right" sx={{ fontWeight: 900, color: BRAND.primary.blue, bgcolor: '#f8fafc', fontFamily: 'monospace' }}>
                            {fmtAmt(entry.closing_balance)}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                    {filteredLedgerEntries.length === 0 && (
                      <TableRow>
                        <TableCell colSpan={8} align="center" sx={{ py: 10, color: '#94a3b8', fontStyle: 'italic' }}>
                          No matching transactions found.
                        </TableCell>
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Pagination Controls */}
              <Box sx={{
                mt: 2.5,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 2
              }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <FormControl size="small" variant="outlined" sx={{ minWidth: 140 }}>
                    <Select
                      value={ledgerRowsPerPage}
                      onChange={(e) => {
                        setLedgerRowsPerPage(Number(e.target.value));
                        setLedgerPage(1);
                      }}
                      size="small"
                      sx={{ height: 32, fontSize: '0.8125rem', bgcolor: '#ffffff', borderRadius: '8px' }}
                    >
                      <MenuItem value={50}>50 per page</MenuItem>
                      <MenuItem value={100}>100 per page</MenuItem>
                      <MenuItem value={200}>200 per page</MenuItem>
                      <MenuItem value={500}>500 per page</MenuItem>
                      <MenuItem value={-1}>All entries</MenuItem>
                    </Select>
                  </FormControl>
                  <Typography variant="body2" sx={{ color: '#64748b', fontWeight: 600, fontSize: '0.8125rem' }}>
                    Showing {Math.min((ledgerPage - 1) * ledgerRowsPerPage + 1, filteredLedgerEntries.length)}–{Math.min(ledgerPage * ledgerRowsPerPage, filteredLedgerEntries.length)} of {filteredLedgerEntries.length} entries
                  </Typography>
                </Box>

                {ledgerRowsPerPage !== -1 && Math.ceil(filteredLedgerEntries.length / ledgerRowsPerPage) > 1 && (
                  <Pagination
                    count={Math.ceil(filteredLedgerEntries.length / ledgerRowsPerPage)}
                    page={ledgerPage}
                    onChange={(e, v) => setLedgerPage(v)}
                    color="primary"
                    size="small"
                    sx={{
                      '& .MuiPaginationItem-root': { fontWeight: 700, borderRadius: '8px' },
                      '& .Mui-selected': { bgcolor: BRAND.primary.blue, color: '#fff', '&:hover': { bgcolor: '#1347c4' } }
                    }}
                  />
                )}
              </Box>
            </>
          ) : (
            <Box sx={{
              py: 12,
              textAlign: 'center',
              bgcolor: '#fff',
              borderRadius: '20px',
              border: '2px dashed #e2e8f0',
            }}>
              {ledgerLoading ? (
                <Stack alignItems="center" spacing={3}>
                  <CircularProgress size={48} thickness={4} sx={{ color: BRAND.primary.blue }} />
                  <Typography variant="h6" sx={{ color: '#64748b', fontWeight: 600 }}>
                    Generating financial statement...
                  </Typography>
                </Stack>
              ) : (
                <Stack alignItems="center" spacing={2}>
                  <Avatar sx={{ bgcolor: '#f8fafc', color: '#cbd5e1', width: 80, height: 80, mb: 1 }}>
                    <InfoIcon sx={{ fontSize: 40 }} />
                  </Avatar>
                  <Typography variant="h6" sx={{ color: '#475569', fontWeight: 700 }}>
                    No statement data available
                  </Typography>
                  <Typography variant="body2" sx={{ color: '#94a3b8', maxWidth: 320 }}>
                    Select a date range and click "Update Report".
                  </Typography>
                </Stack>
              )}
            </Box>
          )}
        </DialogContent>
      </Dialog>

      {/* Reusable Product Form Modal */}
      <ProductFormModal
        open={showAddProductPopup}
        onClose={() => setShowAddProductPopup(false)}
        onSuccess={(newProduct) => {
          if (newProduct) {
            setProducts(prev => [newProduct, ...prev]);
            handleProductSelect(newProduct);
            showSnackbar('Product created and selected successfully!', 'success');
          }
        }}
      />

      {/* Cutter Manager Modal */}
      <CutterManagerModal
        open={cutterModalOpen}
        onClose={() => setCutterModalOpen(false)}
        selectedCutterId={selectedCutterId}
        onCutterSaved={(saved) => {
          fetchCutters();
          if (saved?.cutter_id) {
            setSelectedCutterId(saved.cutter_id);
            setSelectedCutter(saved);
          }
        }}
        onCutterDeleted={(delId) => {
          fetchCutters();
          if (selectedCutterId === delId) {
            setSelectedCutterId('');
            setSelectedCutter(null);
          }
        }}
      />

      {/* Row-Level Addon Picker Modal */}
      <AddonPickerModal
        open={rowAddonModalOpen}
        onClose={() => {
          setRowAddonModalOpen(false);
          setRowAddonTarget(null);
        }}
        selectedAddonIds={(rowAddonTarget?.selected_addons || []).map(a => a.id || a.addon_id)}
        selectedAddons={rowAddonTarget?.selected_addons || []}
        onApply={(ids, selectedList) => {
          if (rowAddonTarget) {
            applyRowAddons(rowAddonTarget.id, selectedList);
          }
        }}
        title={`Ad On's for ${rowAddonTarget?.pro_title || 'Item'}`}
        subtitle="Select add-ons to add or remove for this specific row"
      />

      {/* Entry-Level Addon Picker Modal */}
      <AddonPickerModal
        open={entryAddonModalOpen}
        onClose={() => setEntryAddonModalOpen(false)}
        selectedAddonIds={(productFormData.selected_addons || []).map(a => a.id || a.addon_id)}
        selectedAddons={productFormData.selected_addons || []}
        onApply={(ids, selectedList) => {
          setProductFormData(prev => {
            const addonsTotal = selectedList.reduce(
              (sum, a) => sum + (parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || 0)) || 0),
              0
            );
            const effectiveRate = (parseFloat(prev.rate) || 0) + addonsTotal;
            const quantity = parseFloat(prev.quantity) || 0;
            const amount = Number((quantity * effectiveRate).toFixed(0));

            return {
              ...prev,
              selected_addons: selectedList,
              amount: amount,
            };
          });
        }}
        title={`Ad On's for ${formSelectedProduct?.pro_title || 'New Item'}`}
        subtitle="Select add-ons and customize prices"
      />

      {/* Duplicate Row Dialog */}
      <DuplicateRowDialog
        open={duplicateDialogOpen}
        onClose={() => {
          setDuplicateDialogOpen(false);
          setDuplicateTargetRow(null);
        }}
        targetRow={duplicateTargetRow}
        onDuplicate={(row, count) => handleExecuteDuplicate(row, count)}
      />

      {/* Account Category Popup */}
      <Dialog
        open={showCustomerCategoryPopup}
        onClose={() => setShowCustomerCategoryPopup(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{
          background: 'linear-gradient(45deg, #4caf50 30%, #2e7d32 90%)',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Avatar sx={{
              bgcolor: 'rgba(255,255,255,0.2)',
              mr: 2,
              width: 40,
              height: 40
            }}>
              <BusinessIcon />
            </Avatar>
            <Box>
              <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
                Add Account Category
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.9 }}>
                Create a new account category
              </Typography>
            </Box>
          </Box>
          <IconButton
            onClick={() => setShowCustomerCategoryPopup(false)}
            sx={{ color: 'white' }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 3 }}>
          <Box component="form" sx={{ mt: 2 }}>
            <TextField
              fullWidth
              required
              label="Account Category Title"
              value={customerCategoryFormData.cus_cat_title}
              onChange={(e) => setCustomerCategoryFormData({ cus_cat_title: e.target.value })}
              disabled={isAddingCustomerCategory}
              placeholder="Enter account category title"
              sx={{ mb: 2 }}
            />
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 3, borderTop: 1, borderColor: 'divider' }}>
          <Button
            onClick={() => setShowCustomerCategoryPopup(false)}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleAddCustomerCategory}
            disabled={isAddingCustomerCategory}
            sx={{
              background: 'linear-gradient(45deg, #4caf50 30%, #2e7d32 90%)',
              textTransform: 'none',
              '&:hover': {
                background: 'linear-gradient(45deg, #388e3c 30%, #1b5e20 90%)',
              }
            }}
          >
            {isAddingCustomerCategory ? 'Adding...' : 'Add Category'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Account Type Popup */}
      <Dialog
        open={showCustomerTypePopup}
        onClose={() => setShowCustomerTypePopup(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{
          background: 'linear-gradient(45deg, #2196f3 30%, #9c27b0 90%)',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Avatar sx={{
              bgcolor: 'rgba(255,255,255,0.2)',
              mr: 2,
              width: 40,
              height: 40
            }}>
              <PersonIcon />
            </Avatar>
            <Box>
              <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
                Add Account Type
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.9 }}>
                Create a new account type
              </Typography>
            </Box>
          </Box>
          <IconButton
            onClick={() => setShowCustomerTypePopup(false)}
            sx={{ color: 'white' }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 3 }}>
          <Box component="form" sx={{ mt: 2 }}>
            <TextField
              fullWidth
              required
              label="Account Type Title"
              value={customerTypeFormData.cus_type_title}
              onChange={(e) => setCustomerTypeFormData({ cus_type_title: e.target.value })}
              disabled={isAddingCustomerType}
              placeholder="Enter account type title"
              sx={{ mb: 2 }}
            />
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 3, borderTop: 1, borderColor: 'divider' }}>
          <Button
            onClick={() => setShowCustomerTypePopup(false)}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleAddCustomerType}
            disabled={isAddingCustomerType}
            sx={{
              background: 'linear-gradient(45deg, #2196f3 30%, #9c27b0 90%)',
              textTransform: 'none',
              '&:hover': {
                background: 'linear-gradient(45deg, #1976d2 30%, #7b1fa2 90%)',
              }
            }}
          >
            {isAddingCustomerType ? 'Adding...' : 'Add Type'}
          </Button>
        </DialogActions>
      </Dialog>

      {/* City Popup */}
      <Dialog
        open={showCityPopup}
        onClose={() => setShowCityPopup(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{
          background: 'linear-gradient(45deg, #ff9800 30%, #f57c00 90%)',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between'
        }}>
          <Box sx={{ display: 'flex', alignItems: 'center' }}>
            <Avatar sx={{
              bgcolor: 'rgba(255,255,255,0.2)',
              mr: 2,
              width: 40,
              height: 40
            }}>
              <MapPinIcon />
            </Avatar>
            <Box>
              <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
                Add City
              </Typography>
              <Typography variant="body2" sx={{ opacity: 0.9 }}>
                Create a new city
              </Typography>
            </Box>
          </Box>
          <IconButton
            onClick={() => setShowCityPopup(false)}
            sx={{ color: 'white' }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>

        <DialogContent sx={{ p: 3 }}>
          <Box component="form" sx={{ mt: 2 }}>
            <TextField
              fullWidth
              required
              label="City Name"
              value={cityFormData.city_name}
              onChange={(e) => setCityFormData({ city_name: e.target.value })}
              disabled={isAddingCity}
              placeholder="Enter city name"
              sx={{ mb: 2 }}
            />
          </Box>
        </DialogContent>

        <DialogActions sx={{ p: 3, borderTop: 1, borderColor: 'divider' }}>
          <Button
            onClick={() => setShowCityPopup(false)}
            sx={{ textTransform: 'none' }}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleAddCity}
            disabled={isAddingCity}
            sx={{
              background: 'linear-gradient(45deg, #ff9800 30%, #f57c00 90%)',
              textTransform: 'none',
              '&:hover': {
                background: 'linear-gradient(45deg, #f57c00 30%, #ef6c00 90%)',
              }
            }}
          >
            {isAddingCity ? 'Adding...' : 'Add City'}
          </Button>
        </DialogActions>
      </Dialog>

      <BiometricAuthDialog
        open={authDialogOpen}
        onSuccess={handleAuthSuccess}
        onClose={handleAuthCancel}
      />

      {/* Loss Warning Confirmation Dialog */}
      <Dialog
        open={lossConfirmOpen}
        onClose={() => setLossConfirmOpen(false)}
        maxWidth="sm"
        fullWidth
      >
        <DialogTitle sx={{
          background: 'linear-gradient(45deg, #d32f2f 30%, #f44336 90%)',
          color: 'white',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          p: 2.5
        }}>
          <Typography variant="h6" component="div" sx={{ fontWeight: 'bold' }}>
            ⚠️ Warning: Selling Below Cost Price
          </Typography>
          <IconButton
            onClick={() => setLossConfirmOpen(false)}
            sx={{ color: 'white' }}
          >
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 3, bgcolor: '#fafafa' }}>
          <Typography variant="body1" color="text.primary" sx={{ mb: 2, fontWeight: 'medium' }}>
            The following product(s) in this bill are being sold at a rate less than their cost price (selling at a loss):
          </Typography>
          <Box sx={{
            bgcolor: 'white',
            border: '1px solid #e0e0e0',
            borderRadius: 2,
            overflow: 'hidden',
            mb: 2
          }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: '#ffebee' }}>
                  <TableCell sx={{ fontWeight: 'bold', color: '#c62828' }}>Product</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold', color: '#c62828' }}>Cost Rate</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold', color: '#c62828' }}>Sale Rate</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 'bold', color: '#c62828' }}>Loss/Unit</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {lossItems.map((item, idx) => (
                  <TableRow key={idx}>
                    <TableCell>{item.pro_title}</TableCell>
                    <TableCell align="right" sx={{ color: 'text.secondary' }}>Rs. {item.costPrice.toLocaleString()}</TableCell>
                    <TableCell align="right" sx={{ color: 'error.main', fontWeight: 'bold' }}>Rs. {item.salePrice.toLocaleString()}</TableCell>
                    <TableCell align="right" sx={{ color: 'error.dark', fontWeight: 'bold' }}>
                      Rs. {(item.costPrice - item.salePrice).toLocaleString()}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          <Typography variant="body2" color="text.secondary">
            Are you sure you want to proceed and save this record anyway?
          </Typography>
        </DialogContent>
        <DialogActions sx={{ p: 2.5, bgcolor: '#f5f5f5', borderTop: '1px solid #e0e0e0' }}>
          <Button
            onClick={() => setLossConfirmOpen(false)}
            variant="outlined"
            color="inherit"
            sx={{ textTransform: 'none', borderRadius: 2 }}
          >
            No, Cancel
          </Button>
          <Button
            onClick={async () => {
              setLossConfirmOpen(false);
              await handleSaveBill(true);
            }}
            variant="contained"
            color="error"
            sx={{
              background: 'linear-gradient(45deg, #d32f2f 30%, #f44336 90%)',
              textTransform: 'none',
              borderRadius: 2,
              '&:hover': {
                background: 'linear-gradient(45deg, #b71c1c 30%, #d32f2f 90%)',
              }
            }}
          >
            Yes, Save Anyway
          </Button>
        </DialogActions>
      </Dialog>

      {/* Thermal Printable Container - Redesigned 80mm Receipt */}
      {(() => {
        const activeBillData = currentBillData || selectedBill;
        if (!activeBillData) return <Box id="printable-invoice-thermal" sx={{ display: 'none' }}></Box>;

        const totalAmount = parseFloat(activeBillData.total_amount || 0);
        const discountAmount = parseFloat(activeBillData.discount || 0);
        const shippingAmount = parseFloat(activeBillData.shipping_amount || 0);
        const labourAmount = parseFloat(activeBillData.labour_charges || activeBillData.labour || 0);
        const cutterAmount = (() => {
          let ca = parseFloat(activeBillData.cutter_amount || activeBillData.cutter_charges || 0);
          if (!ca && (activeBillData.reference || activeBillData.notes)) {
            const m = String(activeBillData.reference || activeBillData.notes).match(/\[Cutter:.*?(?:Rs\.?\s*([0-9.]+))\)/i);
            if (m) ca = parseFloat(m[1]) || 0;
          }
          return ca;
        })();
        const cutterName = (() => {
          if (activeBillData.cutter_name) return activeBillData.cutter_name;
          const m = String(activeBillData.reference || activeBillData.notes || '').match(/\[Cutter:\s*([^\]]+)\]/i);
          if (m) return m[1].replace(/\(Rs\.?\s*[0-9.]+\)/i, '').trim();
          return '';
        })();
        const fittingAmount = parseFloat(activeBillData.fitting_charges || 0);
        const hwThermalMatch = String(activeBillData.reference || activeBillData.notes || '').match(/\[Hardware:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
        const hardwareAmount = parseFloat(activeBillData.hardware_amount || 0) || (hwThermalMatch ? parseFloat(hwThermalMatch[1]) : 0);
        const subtotalAmount = totalAmount - labourAmount - cutterAmount - shippingAmount - fittingAmount - hardwareAmount + discountAmount;
        const paidAmount = parseFloat(activeBillData.payment || 0);
        const balanceAmount = totalAmount - paidAmount;

        return (
          <Box
            id="printable-invoice-thermal"
            sx={{
              width: '78mm',
              maxWidth: '78mm',
              bgcolor: '#ffffff',
              color: '#000000',
              mx: 'auto',
              p: '2mm',
              fontFamily: 'monospace, Arial, sans-serif',
              boxSizing: 'border-box',
              display: 'none',
            }}
          >
            {/* Header */}
            <Box sx={{ textAlign: 'center', pb: 1, borderBottom: '2px solid #000' }}>
              <Typography sx={{ fontWeight: 900, fontSize: '16px', color: '#000', mb: 0.1 }}>
                ZAIN TRADERS
              </Typography>
              <Typography sx={{ fontSize: '11px', fontWeight: 800, color: '#334155', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 0.5 }}>
                Mandi Bahauddin
              </Typography>
              <Typography sx={{ fontWeight: 800, fontSize: '17px', fontFamily: '"Noto Nastaliq Urdu", "Jameel Noori Nastaleeq", serif', direction: 'rtl', color: '#000', mb: 0.5 }}>
                {COMPANY.nameUr || 'زین ٹریڈرز منڈی بہاؤالدین'}
              </Typography>
              <Typography sx={{ fontSize: '10.5px', color: '#000', mt: 0.25, mb: 0.25, fontWeight: 600 }}>
                {COMPANY.address || 'Phalia Road , Near Aljannat Petrol pump M.B.Din.'}
              </Typography>
              <Typography className="invoice-store-phone" sx={{ fontSize: '14px', fontWeight: 'bold', mt: 0.25, color: '#000' }}>
                {INVOICE_STORE_PHONE_LINE.replace('Ph:- ', 'Ph: ')}
              </Typography>
              <Typography
                sx={{
                  mt: 0.75,
                  px: 1,
                  py: 0.25,
                  bgcolor: '#000',
                  color: '#fff',
                  fontSize: '11px',
                  fontWeight: 'bold',
                  letterSpacing: '1px',
                  display: 'inline-block',
                }}
              >
                {activeBillData?.is_return ? 'SALE RETURN RECEIPT' : 'SALE RECEIPT'}
              </Typography>
            </Box>

            {/* Meta */}
            <Box sx={{ py: 0.75, fontSize: '11px', borderBottom: '1px dashed #000', color: '#000' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Inv #: <strong>{getBillDisplayNo(activeBillData)}</strong></span>
                <span>Date: <strong>{formatDatePK(activeBillData?.created_at) || '—'}</strong></span>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 0.25 }}>
                <span>Time: <strong>{formatTimePK(activeBillData?.created_at) || '—'}</strong></span>
                <span>Type: <strong>{activeBillData.bill_type || 'BILL'}</strong></span>
              </Box>
              <Box sx={{ mt: 0.25 }}>
                <span>Cust: <strong>{activeBillData.customer?.cus_name || 'Cash Customer'}</strong></span>
              </Box>
              <Box sx={{ mt: 0.25 }}>
                <span>Created By: <strong>{getCreatedByName(activeBillData, currentUser)}</strong></span>
              </Box>
              {activeBillData.customer?.cus_phone_no && (
                <Box sx={{ mt: 0.25 }}>
                  <span>Phone: <strong>{activeBillData.customer.cus_phone_no}</strong></span>
                </Box>
              )}
            </Box>

            {/* Items Header */}
            <Box sx={{ borderBottom: '1px solid #000', py: 0.5, my: 0.5, fontWeight: 'bold', fontSize: '11px', color: '#000' }}>
              <Box sx={{ display: 'flex', alignItems: 'center' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 'bold', flex: 1, color: '#000' }}>Item Description</Typography>
                <Typography sx={{ fontSize: '11px', fontWeight: 'bold', width: '35px', textAlign: 'center', color: '#000' }}>Qty</Typography>
                <Typography sx={{ fontSize: '11px', fontWeight: 'bold', width: '50px', textAlign: 'right', color: '#000' }}>Rate</Typography>
                <Typography sx={{ fontSize: '11px', fontWeight: 'bold', width: '55px', textAlign: 'right', color: '#000' }}>Total</Typography>
              </Box>
            </Box>

            {/* Items List */}
            <Box sx={{ borderBottom: '1px dashed #000', pb: 0.75, mb: 0.75 }}>
              {activeBillData.sale_details && activeBillData.sale_details.length > 0 ? (
                getSaleDetailsInAddOrder(activeBillData.sale_details).flatMap(d => expandInvoiceLineItems(d, allAddons || [])).map((item, i) => (
                  <Box key={i} sx={{ mb: 0.75 }}>
                    <Typography sx={{ fontSize: '11px', fontWeight: 'bold', color: '#000', wordBreak: 'break-word' }}>
                      {item.itemName}{item.width && item.width !== '-' && item.height && item.height !== '-' ? ` (${item.width}"×${item.height}")` : ''}
                    </Typography>
                    <Box sx={{ display: 'flex', alignItems: 'center', color: '#000' }}>
                      <Box sx={{ flex: 1 }} />
                      <Typography sx={{ fontSize: '11px', width: '35px', textAlign: 'center', color: '#000' }}>
                        {item.qtySqFt ? fmtRateQty(item.qtySqFt) : (item.pcs && item.pcs !== '-' ? fmtRateQty(item.pcs) : '1')}
                      </Typography>
                      <Typography sx={{ fontSize: '11px', fontWeight: 'bold', width: '50px', textAlign: 'right', color: '#000' }}>
                        {fmtRateQty(item.rate)}
                      </Typography>
                      <Typography sx={{ fontSize: '11px', fontWeight: 'bold', width: '55px', textAlign: 'right', color: '#000' }}>
                        {fmtAmt(item.amount)}
                      </Typography>
                    </Box>
                  </Box>
                ))
              ) : (
                <Typography sx={{ fontSize: '11px', textAlign: 'center', py: 0.5, color: '#000' }}>No items</Typography>
              )}
            </Box>

            {/* Financial Summary */}
            <Box sx={{ fontSize: '11px', lineHeight: 1.4, color: '#000' }}>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography sx={{ fontSize: '11px', color: '#000' }}>Subtotal</Typography>
                <Typography sx={{ fontSize: '11px', color: '#000' }}>{fmtAmt(subtotalAmount)}</Typography>
              </Box>
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                <Typography sx={{ fontSize: '11px', color: '#000' }}>Discount</Typography>
                <Typography sx={{ fontSize: '11px', color: '#000' }}>
                  {discountAmount > 0 ? `-${fmtAmt(discountAmount)}` : '0'}
                </Typography>
              </Box>
              {shippingAmount > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Shipping / Delivery</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>+{fmtAmt(shippingAmount)}</Typography>
                </Box>
              )}
              {labourAmount > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Labour Charges</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>+{fmtAmt(labourAmount)}</Typography>
                </Box>
              )}
              {cutterAmount > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Cutter Charges{cutterName ? ` (${cutterName})` : ''}</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>+{fmtAmt(cutterAmount)}</Typography>
                </Box>
              )}
              {fittingAmount > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Fitting Charges</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>+{fmtAmt(fittingAmount)}</Typography>
                </Box>
              )}
              {hardwareAmount > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Hardware Charges</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>+{fmtAmt(hardwareAmount)}</Typography>
                </Box>
              )}
              <Box
                sx={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontWeight: '900',
                  fontSize: '12px',
                  borderTop: '2px solid #000',
                  borderBottom: '2px solid #000',
                  py: 0.25,
                  my: 0.5,
                }}
              >
                <Typography sx={{ fontSize: '12px', fontWeight: '900', color: '#000' }}>GRAND TOTAL</Typography>
                <Typography sx={{ fontSize: '12px', fontWeight: '900', color: '#000' }}>{fmtAmt(totalAmount)}</Typography>
              </Box>

              {/* Payments */}
              {parseFloat(activeBillData.cash_payment || 0) > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Cash Paid</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>{fmtAmt(activeBillData.cash_payment)}</Typography>
                </Box>
              )}
              {parseFloat(activeBillData.bank_payment || 0) > 0 && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Bank ({activeBillData.bank_title || 'Bank'})</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>{fmtAmt(activeBillData.bank_payment)}</Typography>
                </Box>
              )}
              {!isWalkinCustomer(activeBillData?.customer) && activeBillData.previous_balance !== undefined && (
                <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>Prev Balance</Typography>
                  <Typography sx={{ fontSize: '11px', color: '#000' }}>{fmtAmt(Math.abs(parseFloat(activeBillData.previous_balance)))}</Typography>
                </Box>
              )}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 'bold', mt: 0.5, pt: 0.5, borderTop: '1px dashed #000' }}>
                <Typography sx={{ fontSize: '11px', fontWeight: 'bold', color: '#000' }}>Remaining Balance</Typography>
                <Typography sx={{ fontSize: '11px', fontWeight: 'bold', color: '#000' }}>
                  {fmtAmt(balanceAmount)}
                </Typography>
              </Box>
            </Box>

            {/* Footer */}
            <Box sx={{ textAlign: 'center', borderTop: '1px solid #000', mt: 1, pt: 0.75 }}>
              <Typography sx={{ fontSize: '11px', fontWeight: 'bold', direction: 'rtl', color: '#000' }}>
                شکریہ! دوبارہ تشریف لائیےگا
              </Typography>
              <Typography sx={{ fontSize: '10px', color: '#333', mt: 0.25 }}>
                Thank you for your business!
              </Typography>
            </Box>
          </Box>
        );
      })()}
    </>
  );
}

export default function SalesPage() {
  return (
    <Suspense fallback={
      <DashboardLayout>
        <Container maxWidth={false} sx={{ py: 4 }}>
          <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '400px' }}>
            <CircularProgress />
          </Box>
        </Container>
      </DashboardLayout>
    }>
      <SalesPageContent key={salesPageBootId} />
    </Suspense>
  );
}
