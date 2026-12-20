'use client';

import ProductFormModal from '@/components/products/ProductFormModal';

import { useState, useEffect, useMemo, useCallback, Suspense } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { formatDatePK } from '@/lib/date-helper';
import { BRAND, COMPANY } from '@/lib/brand-theme';
import { calculateGlassDimensions, getProductFormula, parseSizeDetails } from '@/lib/glass-formula';
import { openAccountLedgerTab, FINANCE_LEDGER_PATH } from '@/lib/ledger-tabs';
import { resolveCashAccountForUser } from '@/lib/user-cash-account';
import DashboardLayout from '../components/dashboard-layout';
import DateFilterInput from '../components/date-filter-input';
import SaveProgressBackdrop from '../components/save-progress-backdrop';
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
  Tooltip,
  Avatar,
  Select,
  MenuItem,
  FormControl,
  InputLabel,
  FormControlLabel,
  Switch,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Divider
} from '@mui/material';

import {

  Add as AddIcon,
  Search as SearchIcon,
  ArrowBack as ArrowBackIcon,
  Edit as EditIcon,
  Delete as DeleteIcon,
  Visibility as VisibilityIcon,
  KeyboardArrowUp as ArrowUpIcon,
  KeyboardArrowDown as ArrowDownIcon,
  ShoppingCart as ShoppingCartIcon,
  Receipt as ReceiptIcon,
  ReceiptLong as ReceiptLongIcon,
  Print as PrintIcon,
  AttachMoney as AttachMoneyIcon,
  TrendingDown as TrendingDownIcon,
  Description as DescriptionIcon,
  Clear as ClearIcon,
  Person as PersonIcon,
  FilterList as FilterIcon,
  MonetizationOn as MoneyIcon,
  Phone as PhoneIcon,
  Close as CloseIcon,
  LocationOn as MapPinIcon,
  Business as BusinessIcon,
  ContentCut as CutterIcon,
  ContentCopy as ContentCopyIcon,
} from '@mui/icons-material';

import CutterManagerModal from '@/components/cutters/CutterManagerModal';
import AddonPickerModal from '@/components/addons/AddonPickerModal';
import DuplicateRowDialog from '@/components/common/DuplicateRowDialog';
import { handleGridKeyDown, gridNavProps } from '@/lib/grid-keyboard-nav';
import CommercialInvoiceReceipt from '@/components/invoices/CommercialInvoiceReceipt';
import { printDirectBillLabels } from '@/lib/print-glass-label';
import { printReceiptReport, downloadReceiptPdf } from '@/lib/invoice-report-service';
import PictureAsPdfIcon from '@mui/icons-material/PictureAsPdf';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import QrCode2Icon from '@mui/icons-material/QrCode2';

const fmtAmt = (val) => {
  const n = parseFloat(val || 0);
  if (n % 1 === 0) return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
  return n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
};

const QUOTE_PAGE_CARD_SX = {
  borderRadius: '12px',
  border: '1px solid #dce3ed',
  boxShadow: '0 1px 4px rgba(15, 23, 42, 0.06)',
  bgcolor: '#ffffff',
  overflow: 'hidden',
};

const QUOTE_EXCEL_TABLE_SX = {
  minWidth: 1100,
  borderCollapse: 'collapse',
  '& .MuiTableCell-root': {
    border: '1px solid #cbd5e1',
    py: 0.65,
    px: 1.1,
    fontSize: '0.8125rem',
    lineHeight: 1.35,
  },
};

const QUOTE_EXCEL_HEAD_SX = {
  bgcolor: '#e8effd',
  color: '#1347c4',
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

const QUOTE_NUM_CELL_SX = {
  textAlign: 'right',
  fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  fontVariantNumeric: 'tabular-nums',
};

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

const QUOTE_STATS_GRID = {
  display: 'grid',
  gridTemplateColumns: {
    xs: 'repeat(2, 1fr)',
    sm: 'repeat(2, 1fr)',
    lg: 'repeat(4, 1fr)',
  },
  gap: 1.5,
  width: '100%',
};

const QUOTE_FILTER_GRID = {
  display: 'grid',
  gridTemplateColumns: {
    xs: '1fr',
    sm: 'repeat(2, 1fr)',
    md: 'repeat(4, 1fr)',
  },
  gap: { xs: 1.5, md: 2 },
  width: '100%',
};

const QUOTE_FILTER_FIELD_SX = {
  '& .MuiOutlinedInput-root': {
    borderRadius: '8px',
    bgcolor: '#fff',
    fontSize: '0.8125rem',
    '& fieldset': { borderColor: '#cbd5e1' },
    '&:hover fieldset': { borderColor: '#94a3b8' },
    '&.Mui-focused fieldset': {
      borderColor: BRAND.supporting.periwinkle,
      borderWidth: '1.5px',
    },
  },
  '& .MuiInputLabel-root': { fontSize: '0.8125rem', fontWeight: 500 },
};

const getSortLabel = (value) => {
  const labels = {
    'created_at-desc': 'Newest First',
    'created_at-asc': 'Oldest First',
    'customer-asc': 'Customer A-Z',
    'customer-desc': 'Customer Z-A',
    'total_amount-desc': 'Amount High-Low',
    'total_amount-asc': 'Amount Low-High',
  };
  return labels[value] || 'Newest First';
};

const getQuotationPrintTotals = (billData) => {
  const totalAmount = parseFloat(billData?.total_amount || 0);
  const discountAmount = parseFloat(billData?.discount || 0);
  const shippingAmount = parseFloat(billData?.shipping_amount || 0);
  const labourAmount = parseFloat(billData?.labour_charges || billData?.labour || 0);
  const refStr = String(billData?.reference || billData?.notes || '');
  const fitterAmount = parseFloat(billData?.fitting_charges || (refStr.match(/\[Fitter Amount:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i) || [])[1] || 0) || 0;
  const hardwareAmount = parseFloat(billData?.hardware_amount || (refStr.match(/\[Hardware:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i) || [])[1] || 0) || 0;
  const itemsSubtotal = (billData?.sale_details || []).reduce(
    (sum, d) => sum + parseFloat(d.total_amount || 0),
    0
  ) || totalAmount - labourAmount - shippingAmount - fitterAmount - hardwareAmount + discountAmount;
  return { totalAmount, discountAmount, shippingAmount, labourAmount, fitterAmount, hardwareAmount, itemsSubtotal };
};

function QuotationPrintTemplates({ billData }) {
  if (!billData) return null;

  const { totalAmount, discountAmount, shippingAmount, labourAmount, fitterAmount, hardwareAmount, itemsSubtotal } = getQuotationPrintTotals(billData);
  const details = billData.sale_details || [];
  const quoteDate = formatDatePK(billData.created_at) || new Date(billData.created_at || Date.now()).toLocaleDateString('en-GB');

  return (
    <>
      {/* A4 — off screen until print */}
      <Box sx={{ position: 'absolute', left: '-9999px', top: '-9999px', width: '21cm', overflow: 'hidden', pointerEvents: 'none' }}>
        <Box id="printable-invoice-a4" sx={{ width: '100%', bgcolor: '#fff' }}>
          <CommercialInvoiceReceipt bill={billData} isQuotation={true} />
        </Box>
      </Box>

      {/* Thermal — off screen until print */}
      <Box sx={{ position: 'absolute', left: '-9999px', top: '-9999px', width: '80mm', overflow: 'hidden', pointerEvents: 'none' }}>
        <Box
          id="printable-invoice-thermal"
          sx={{
            width: '78mm',
            maxWidth: '78mm',
            bgcolor: '#fff',
            color: '#000',
            p: '2mm',
            fontFamily: 'monospace, Arial, sans-serif',
            boxSizing: 'border-box',
          }}
        >
          <Box sx={{ textAlign: 'center', pb: 1, borderBottom: '2px solid #000' }}>
            <Typography sx={{ fontSize: '15px', fontWeight: '900', color: '#000', mb: 0.25 }}>{COMPANY.name}</Typography>
            <Typography sx={{ fontSize: '14px', fontWeight: 900, direction: 'rtl' }}>{COMPANY.nameUr}</Typography>
            <Typography sx={{ fontSize: '10px', direction: 'rtl', mt: 0.25 }}>{COMPANY.address}</Typography>
            <Typography sx={{ fontSize: '10px', fontWeight: 700, mt: 0.25 }}>Ph: {COMPANY.phones.join(', ')}</Typography>
            <Box sx={{ mt: 0.75, px: 1, py: 0.25, bgcolor: '#000', color: '#fff', display: 'inline-block', fontSize: '10px', fontWeight: 800, letterSpacing: 1 }}>
              QUOTATION
            </Box>
          </Box>

          <Box sx={{ py: 0.75, fontSize: '10px', borderBottom: '1px dashed #000' }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
              <span>Quot #: <strong>{billData.sale_id}</strong></span>
              <span>Date: <strong>{quoteDate}</strong></span>
            </Box>
            <Box sx={{ mt: 0.25 }}>Cust: <strong>{billData.customer?.cus_name || 'N/A'}</strong></Box>
          </Box>

          <Box sx={{ borderBottom: '1px solid #000', py: 0.4, my: 0.4, fontSize: '10px', fontWeight: 700 }}>
            <Box sx={{ display: 'flex' }}>
              <Box sx={{ flex: 1 }}>Item</Box>
              <Box sx={{ width: 28, textAlign: 'center' }}>Qty</Box>
              <Box sx={{ width: 42, textAlign: 'right' }}>Rate</Box>
              <Box sx={{ width: 46, textAlign: 'right' }}>Total</Box>
            </Box>
          </Box>

          <Box sx={{ borderBottom: '1px dashed #000', pb: 0.5, mb: 0.5 }}>
            {details.length > 0 ? details.map((d, i) => (
              <Box key={i} sx={{ mb: 0.5, fontSize: '10px' }}>
                <Typography sx={{ fontWeight: 700, wordBreak: 'break-word', fontSize: '10px' }}>{d.product?.pro_title || 'Item'}</Typography>
                <Box sx={{ display: 'flex' }}>
                  <Box sx={{ flex: 1 }} />
                  <Box sx={{ width: 28, textAlign: 'center' }}>{d.qnty}</Box>
                  <Box sx={{ width: 42, textAlign: 'right' }}>{fmtAmt(d.unit_rate)}</Box>
                  <Box sx={{ width: 46, textAlign: 'right', fontWeight: 700 }}>{fmtAmt(d.total_amount)}</Box>
                </Box>
              </Box>
            )) : (
              <Typography sx={{ fontSize: '10px', textAlign: 'center' }}>No items</Typography>
            )}
          </Box>

          <Box sx={{ fontSize: '10px', lineHeight: 1.45 }}>
            <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Subtotal</span><span>{fmtAmt(itemsSubtotal)}</span></Box>
            {fitterAmount > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Fitter</span><span>{fmtAmt(fitterAmount)}</span></Box>
            )}
            {hardwareAmount > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Hardware</span><span>{fmtAmt(hardwareAmount)}</span></Box>
            )}
            {labourAmount > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Labour</span><span>{fmtAmt(labourAmount)}</span></Box>
            )}
            {shippingAmount > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Delivery</span><span>{fmtAmt(shippingAmount)}</span></Box>
            )}
            {discountAmount > 0 && (
              <Box sx={{ display: 'flex', justifyContent: 'space-between' }}><span>Discount</span><span>-{fmtAmt(discountAmount)}</span></Box>
            )}
            <Box sx={{ display: 'flex', justifyContent: 'space-between', fontWeight: 900, fontSize: '11px', borderTop: '2px solid #000', borderBottom: '2px solid #000', py: 0.3, my: 0.4 }}>
              <span>QUOTED TOTAL</span><span>{fmtAmt(totalAmount)}</span>
            </Box>
          </Box>

          <Box sx={{ textAlign: 'center', borderTop: '1px solid #000', mt: 0.75, pt: 0.5, fontSize: '10px' }}>
            <Typography sx={{ fontWeight: 700, direction: 'rtl', fontSize: '10px' }}>شکریہ! دوبارہ تشریف لائیےگا</Typography>
            <Typography sx={{ fontSize: '9px', mt: 0.2 }}>Quotation — not a tax invoice</Typography>
          </Box>
        </Box>
      </Box>
    </>
  );
}

function QuotationsPageContent() {
  const searchParams = useSearchParams();
  const router = useRouter();

  // State management
  const [sales, setSales] = useState([]);
  const [customers, setCustomers] = useState([]);
  const [customerTypes, setCustomerTypes] = useState([]);
  const [products, setProducts] = useState([]);
  const [showAddProductModal, setShowAddProductModal] = useState(false);
  const [stores, setStores] = useState([]);
  const [listLoading, setListLoading] = useState(true);
  const [savingQuotation, setSavingQuotation] = useState(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState('');

  // Filter state
  const [searchTerm, setSearchTerm] = useState('');
  const [filterCustomer, setFilterCustomer] = useState('');
  const [filterBillType, setFilterBillType] = useState('QUOTATION');
  const [filterStore, setFilterStore] = useState('');
  const [filterPaymentType, setFilterPaymentType] = useState('');
  const [filterMinAmount, setFilterMinAmount] = useState('');
  const [filterMaxAmount, setFilterMaxAmount] = useState('');
  const [filterBalanceStatus, setFilterBalanceStatus] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  // Bill view state
  const [viewBillDialog, setViewBillDialog] = useState(false);
  const [selectedBill, setSelectedBill] = useState(null);
  const [currentView, setCurrentView] = useState('list');

  // Form state for sales creation
  const [formSelectedCustomer, setFormSelectedCustomer] = useState(null);
  const [selectedCustomerTypeFilter, setSelectedCustomerTypeFilter] = useState(null);
  const [formSelectedProduct, setFormSelectedProduct] = useState(null);
  const [formSelectedStore, setFormSelectedStore] = useState(null);

  // Bill price type state ('Retail' vs 'Whole sale')
  const [billPriceType, setBillPriceType] = useState('Retail');

  // Product form state
  const [productFormData, setProductFormData] = useState({
    width_in: '',
    height_in: '',
    calc_width: '',
    calc_height: '',
    pieces: 1,
    quantity: 1,
    rate: 0,
    amount: 0,
    stock: 0,
    comments: '',
    selected_addons: []
  });

  // Product table state
  const [productTableData, setProductTableData] = useState([]);
  const [lastChargedRate, setLastChargedRate] = useState(null);
  const [rowLastRates, setRowLastRates] = useState({});

  useEffect(() => {
    const cusId = formSelectedCustomer?.cus_id;
    const proId = formSelectedProduct?.pro_id;
    if (!cusId || !proId) {
      setLastChargedRate(null);
      return;
    }
    let isMounted = true;
    fetch(`/api/sales/last-rate?cus_id=${cusId}&pro_id=${proId}`)
      .then(res => res.json())
      .then(data => {
        if (isMounted) {
          setLastChargedRate(data?.last_rate ?? null);
        }
      })
      .catch(() => {
        if (isMounted) setLastChargedRate(null);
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

  // Transport state
  const [transportOptions, setTransportOptions] = useState([]);
  const [transportAccounts, setTransportAccounts] = useState([]);
  const [newTransport, setNewTransport] = useState({
    amount: 0,
    accountId: ''
  });

  // Bank accounts state
  const [bankAccounts, setBankAccounts] = useState([]);

  // Payment and calculation state
  const [paymentData, setPaymentData] = useState({
    cash: 0,
    bank: 0,
    bankAccountId: '',
    totalCashReceived: 0,
    discount: 0,
    labour: 0,
    deliveryCharges: 0,
    fitterAmount: 0,
    hardwareAmount: 0,
    notes: ''
  });

  // Bill type state - Fixed to QUOTATION
  const [billType, setBillType] = useState('QUOTATION');

  // Edit sale state
  const [editSaleId, setEditSaleId] = useState(null);
  const [formulas, setFormulas] = useState([]);

  // Customer creation popup state
  const [customerPopupOpen, setCustomerPopupOpen] = useState(false);
  const [customerCategories, setCustomerCategories] = useState([]);
  const [cities, setCities] = useState([]);
  const [productCategories, setProductCategories] = useState([]);
  const [productSubcategories, setProductSubcategories] = useState([]);
  const [newCustomer, setNewCustomer] = useState({
    cus_name: '',
    cus_phone_no: '',
    cus_phone_no2: '',
    cus_reference: '',
    cus_account_info: '',
    other: '',
    cus_category: '',
    cus_type: '',
    cus_balance: 0,
    CNIC: '',
    NTN_NO: '',
    name_urdu: '',
    city_id: ''
  });

  // Additional filter states
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [sortBy, setSortBy] = useState('created_at');
  const [sortOrder, setSortOrder] = useState('desc');

  // Current bill data for printing (from create view)
  const [currentBillData, setCurrentBillData] = useState(null);
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const [activeReceiptCopy, setActiveReceiptCopy] = useState('OFFICE');
  const [isSendingWhatsApp, setIsSendingWhatsApp] = useState(false);

  // Snackbar state
  const [snackbar, setSnackbar] = useState({
    open: false,
    message: '',
    severity: 'success'
  });

  // Helper functions
  const showSnackbar = (message, severity = 'success') => {
    setSnackbar({ open: true, message, severity });
  };

  const beginSaving = (message) => {
    setSavingQuotation(true);
    setSaveStatusMessage(message);
  };

  const updateSaveStatus = (message) => {
    setSaveStatusMessage(message);
  };

  const endSaving = () => {
    setSavingQuotation(false);
    setSaveStatusMessage('');
  };

  const handleSnackbarClose = () => {
    setSnackbar(prev => ({ ...prev, open: false }));
  };

  // Filter sales based on search criteria
  const filteredSales = useMemo(() => {
    if (!Array.isArray(sales) || sales.length === 0) {
      return [];
    }

    return sales.filter(sale => {
      const matchesSearch = searchTerm === '' ||
        sale.sale_id?.toString().includes(searchTerm) ||
        sale.customer?.cus_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
        sale.reference?.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesCustomer = filterCustomer === '' ||
        sale.customer?.cus_id?.toString() === filterCustomer;

      // Always filter by QUOTATION type for this page
      const matchesBillType = sale.bill_type === 'QUOTATION';

      const matchesStore = filterStore === '' ||
        (sale.sale_details && sale.sale_details.some(detail =>
          detail.store?.storeid?.toString() === filterStore ||
          detail.store_id?.toString() === filterStore
        ));

      const matchesPaymentType = filterPaymentType === '' ||
        sale.payment_type === filterPaymentType;

      const totalAmount = parseFloat(sale.total_amount || 0);
      const matchesMinAmount = filterMinAmount === '' ||
        totalAmount >= parseFloat(filterMinAmount);
      const matchesMaxAmount = filterMaxAmount === '' ||
        totalAmount <= parseFloat(filterMaxAmount);

      const balance = parseFloat(sale.total_amount || 0) - parseFloat(sale.payment || 0);
      const matchesBalanceStatus = filterBalanceStatus === '' ||
        (filterBalanceStatus === 'with_balance' && balance > 0) ||
        (filterBalanceStatus === 'without_balance' && balance <= 0) ||
        (filterBalanceStatus === 'overpaid' && balance < 0);

      const matchesDateFrom = dateFrom === '' ||
        (dateFrom && sale.created_at && new Date(sale.created_at) >= new Date(dateFrom));

      const matchesDateTo = dateTo === '' ||
        (dateTo && sale.created_at && new Date(sale.created_at) <= new Date(dateTo));

      return matchesSearch && matchesCustomer && matchesBillType && matchesStore &&
        matchesPaymentType && matchesMinAmount && matchesMaxAmount &&
        matchesBalanceStatus && matchesDateFrom && matchesDateTo;
    });
  }, [sales, searchTerm, filterCustomer, filterStore, filterPaymentType, filterMinAmount, filterMaxAmount, filterBalanceStatus, dateFrom, dateTo]);

  const sortedQuotations = useMemo(() => {
    const list = [...filteredSales];
    list.sort((a, b) => {
      let aVal;
      let bVal;
      if (sortBy === 'customer') {
        aVal = (a.customer?.cus_name || '').toLowerCase();
        bVal = (b.customer?.cus_name || '').toLowerCase();
        return sortOrder === 'asc' ? aVal.localeCompare(bVal) : bVal.localeCompare(aVal);
      }
      if (sortBy === 'total_amount') {
        aVal = parseFloat(a.total_amount || 0);
        bVal = parseFloat(b.total_amount || 0);
      } else {
        aVal = new Date(a.created_at || 0).getTime();
        bVal = new Date(b.created_at || 0).getTime();
      }
      return sortOrder === 'asc' ? aVal - bVal : bVal - aVal;
    });
    return list;
  }, [filteredSales, sortBy, sortOrder]);

  const quotationStats = useMemo(() => {
    const list = sortedQuotations;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    return {
      totalCount: list.length,
      totalValue: list.reduce((s, q) => s + parseFloat(q.total_amount || 0), 0),
      totalDiscount: list.reduce((s, q) => s + parseFloat(q.discount || 0), 0),
      thisMonth: list.filter((q) => q.created_at && new Date(q.created_at) >= monthStart).length,
    };
  }, [sortedQuotations]);

  const renderQuotationLineItemsCell = (sale) => {
    const details = sale.sale_details || [];
    if (details.length === 0) return <Typography sx={{ fontSize: '0.8125rem', color: '#94a3b8' }}>—</Typography>;
    const preview = details.slice(0, 2).map((d) => {
      const title = d.product?.pro_title || 'Item';
      const qty = parseFloat(d.qnty || 0);
      return `${title} (${qty})`;
    }).join(', ');
    const more = details.length > 2 ? ` +${details.length - 2} more` : '';
    return (
      <Typography sx={{ fontSize: '0.8125rem', color: '#475569', lineHeight: 1.4 }} title={preview + more}>
        {preview}{more}
      </Typography>
    );
  };

  const handleOpenCustomerLedger = (sale, e) => {
    if (e) e.stopPropagation();
    const cusId = sale?.cus_id ?? sale?.customer?.cus_id;
    const cusName = sale?.customer?.cus_name;
    if (!cusId) {
      showSnackbar('Customer not found for this quotation', 'error');
      return;
    }
    openAccountLedgerTab(cusId, cusName);
    router.push(FINANCE_LEDGER_PATH);
  };

  const handleNewQuotation = () => {
    setEditSaleId(null);
    setFormSelectedCustomer(null);
    setSelectedCustomerTypeFilter(null);
    setFormSelectedProduct(null);
    setFormSelectedStore(stores.length > 0 ? stores[0] : null);
    setProductTableData([]);
    setTransportOptions([]);
    setPaymentData({
      cash: 0,
      bank: 0,
      bankAccountId: '',
      totalCashReceived: 0,
      discount: 0,
      labour: 0,
      deliveryCharges: 0,
      fitterAmount: 0,
      hardwareAmount: 0,
      notes: '',
    });
    setBillType('QUOTATION');
    setCurrentView('create');
  };

  useEffect(() => {
    const viewParam = searchParams?.get('view');
    if (viewParam === 'create') {
      handleNewQuotation();
    }
  }, [searchParams]);

  // Fetch data
  const fetchData = async () => {
    try {
      setListLoading(true);

      const salesRes = await fetch('/api/sales');
      if (salesRes.ok) {
        const salesData = await salesRes.json();
        setSales(Array.isArray(salesData) ? salesData : []);
      } else {
        setSales([]);
      }

      const [customersRes, productsRes, customerTypesRes, storesRes, customerCategoriesRes, citiesRes, formulasRes, catsRes, subCatsRes] = await Promise.all([
        fetch('/api/customers?dropdown=true'),
        fetch('/api/products?dropdown=true'),
        fetch('/api/customer-types'),
        fetch('/api/stores'),
        fetch('/api/customer-category'),
        fetch('/api/cities'),
        fetch('/api/formulas'),
        fetch('/api/categories'),
        fetch('/api/subcategories')
      ]);

      await fetchTransportAccounts();
      await fetchBankAccounts();

      if (customersRes.ok) {
        const customersResponse = await customersRes.json();
        const customersData = customersResponse.value || customersResponse;
        setCustomers(customersData || []);
      }

      if (productsRes.ok) {
        const productsData = await productsRes.json();
        const list = Array.isArray(productsData) ? productsData : (productsData?.products || productsData?.data || []);
        setProducts(list);
      } else {
        console.error('Failed to load products for quotation form:', productsRes.status);
        setProducts([]);
      }

      if (customerTypesRes.ok) {
        const customerTypesResponse = await customerTypesRes.json();
        const customerTypesData = customerTypesResponse.value || customerTypesResponse;
        setCustomerTypes(customerTypesData || []);
      }

      if (storesRes.ok) {
        const storesResponse = await storesRes.json();
        const storesData = storesResponse.data || storesResponse;
        setStores(Array.isArray(storesData) ? storesData : []);
      }

      if (customerCategoriesRes.ok) {
        const customerCategoriesData = await customerCategoriesRes.json();
        setCustomerCategories(customerCategoriesData || []);
      }

      if (citiesRes.ok) {
        const citiesData = await citiesRes.json();
        setCities(citiesData || []);
      }

      if (formulasRes && formulasRes.ok) {
        const formulasData = await formulasRes.json();
        setFormulas(Array.isArray(formulasData) ? formulasData : []);
      }

      if (catsRes && catsRes.ok) {
        const catsData = await catsRes.json();
        setProductCategories(Array.isArray(catsData) ? catsData : []);
      }

      if (subCatsRes && subCatsRes.ok) {
        const subCatsData = await subCatsRes.json();
        setProductSubcategories(Array.isArray(subCatsData) ? subCatsData : []);
      }

    } catch (error) {
      console.error('Error fetching data:', error);
      showSnackbar('Error fetching data', 'error');
    } finally {
      setListLoading(false);
    }
  };

  // Fetch data on component mount
  useEffect(() => {
    fetchData();
  }, []);

  // Transport functions
  const fetchTransportAccounts = async () => {
    try {
      const response = await fetch('/api/customers?dropdown=true');
      if (response.ok) {
        const accountsData = await response.json();
        const transportAccountsData = accountsData.filter(account =>
          account.customer_type &&
          account.customer_type.cus_type_title &&
          account.customer_type.cus_type_title.toLowerCase().includes('transport')
        );
        setTransportAccounts(transportAccountsData);
      }
    } catch (error) {
      console.error('Error fetching transport accounts:', error);
    }
  };

  const handleAddTransport = () => {
    if (newTransport.amount <= 0) {
      showSnackbar('Please enter a valid amount', 'error');
      return;
    }
    if (!newTransport.accountId) {
      showSnackbar('Please select a transport account', 'error');
      return;
    }

    const selectedAccount = transportAccounts.find(account => account.cus_id === parseInt(newTransport.accountId));

    const transport = {
      id: Date.now(),
      name: selectedAccount ? selectedAccount.cus_name : 'Unknown Account',
      amount: parseFloat(newTransport.amount),
      accountId: newTransport.accountId,
      accountName: selectedAccount ? selectedAccount.cus_name : 'Unknown Account'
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
    return transportOptions.reduce((sum, transport) => {
      return sum + (parseFloat(transport.amount) || 0);
    }, 0);
  };

  // Bank accounts functions
  const fetchBankAccounts = async () => {
    try {
      const response = await fetch('/api/customers?dropdown=true');
      if (response.ok) {
        const accountsData = await response.json();
        const bankAccountsData = accountsData.filter(account => {
          return account.customer_type &&
            account.customer_type.cus_type_title &&
            account.customer_type.cus_type_title.toLowerCase().includes('bank account');
        });
        setBankAccounts(bankAccountsData);
      }
    } catch (error) {
      console.error('Error fetching bank accounts:', error);
    }
  };

  // Handle edit quotation
  const handleEdit = async (sale) => {
    try {
      setListLoading(true);
      showSnackbar('Loading quotation details...', 'info');

      const response = await fetch(`/api/sales?id=${sale.sale_id}`);
      if (!response.ok) throw new Error('Failed to fetch quotation details');

      const fullSale = await response.json();
      const saleData = Array.isArray(fullSale) ? fullSale[0] : fullSale;

      setFormSelectedCustomer(saleData.customer);

      const storeId = saleData.store_id || (saleData.sale_details?.[0]?.store_id);
      const store = stores.find(s => s.storeid == storeId) || (stores.length > 0 ? stores[0] : null);
      if (store) setFormSelectedStore(store);

      const tableData = (saleData.sale_details || []).map((d, index) => {
        const prod = d.product || products.find(p => p.pro_id === d.pro_id);
        const parsed = parseSizeDetails(d.size, prod, formulas);
        const qnty = parseFloat(d.qnty) || 0;
        const rate = parseFloat(d.unit_rate) || 0;
        const amt = parseFloat(d.total_amount) || (qnty * rate) || 0;
        const prodFormula = getProductFormula(prod, products, formulas);
        const sNo = d.serial_no || d.vehicle_no || (d.size ? d.size.match(/\[(?:S#|Sr#?):\s*([^\]]+)\]/i)?.[1] : null) || (index + 1);
        const isGeneral =
          d.pro_id === 3 ||
          prod?.pro_title?.toLowerCase().includes('general product') ||
          /^(?:General:\s*|\[General:\s*)/i.test(String(d.size || '').trim());
        const genMatch = String(d.size || '').trim().match(/^(?:General:\s*|\[General:\s*)([^\]\n]+)\]?/i);
        let title = prod?.pro_title || prod?.pro_name || d.pro_title || 'Unknown Product';
        if (isGeneral && genMatch) {
          title = genMatch[1].split(' - ')[0].trim() || title;
        }
        return {
          id: d.sale_detail_id || `${Date.now()}-${index}-${Math.random().toString(36).slice(2, 6)}`,
          serial_no: sNo,
          pro_id: d.pro_id,
          pro_title: title,
          is_general: isGeneral,
          product: prod || { pro_id: d.pro_id, pro_title: title },
          storeid: store?.storeid,
          store_name: store?.store_name,
          quantity: qnty,
          rate: rate,
          glass_rate: rate,
          amount: amt,
          stock: 0,
          ...parsed,
          size: d.size || '',
          formula: prodFormula
        };
      });
      setProductTableData(tableData);

      const rawRef = String(saleData.reference || '');
      const fitMatch = rawRef.match(/\[Fitter Amount:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
      const hwMatch = rawRef.match(/\[Hardware:\s*(?:Rs\.?\s*)?([0-9.]+)\]/i);
      const cleanedNotes = rawRef
        .replace(/\s*\[Fitter Amount:[^\]]*\]/gi, '')
        .replace(/\s*\[Hardware:[^\]]*\]/gi, '')
        .trim();

      setPaymentData({
        cash: parseFloat(saleData.cash_payment || 0),
        bank: parseFloat(saleData.bank_payment || 0),
        bankAccountId: saleData.debit_account_id || '',
        totalCashReceived: parseFloat(saleData.payment || 0),
        discount: parseFloat(saleData.discount || 0),
        labour: parseFloat(saleData.labour_charges || saleData.labour || 0),
        deliveryCharges: parseFloat(saleData.shipping_amount || 0),
        fitterAmount: fitMatch ? parseFloat(fitMatch[1]) || 0 : 0,
        hardwareAmount: hwMatch ? parseFloat(hwMatch[1]) || 0 : 0,
        notes: cleanedNotes
      });

      setTransportOptions([]);
      setBillType('QUOTATION');
      setEditSaleId(saleData.sale_id);
      setCurrentView('create');

    } catch (e) {
      console.error('Error editing quotation:', e);
      showSnackbar('Error loading quotation details', 'error');
    } finally {
      setListLoading(false);
    }
  };

  // Auto-select first store when stores load
  useEffect(() => {
    if (!formSelectedStore && Array.isArray(stores) && stores.length > 0) {
      setFormSelectedStore(stores[0]);
    }
  }, [stores]);

  // Live split amounts for current entry row (Glass Total, Ad-ons Total, Net Total)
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

  const calculateGlassTotal = () => {
    return productTableData.reduce((sum, p) => {
      const gAmt = p.glass_amount !== undefined
        ? parseFloat(p.glass_amount)
        : (parseFloat(p.quantity || 0) * parseFloat(p.rate || 0));
      return sum + (Number.isFinite(gAmt) ? gAmt : 0);
    }, 0);
  };

  const calculateAddonsTotal = () => {
    return productTableData.reduce((sum, p) => {
      const aAmt = p.addons_amount !== undefined
        ? parseFloat(p.addons_amount)
        : (parseFloat(p.quantity || 0) * parseFloat(p.addons_rate || 0));
      return sum + (Number.isFinite(aAmt) ? aAmt : 0);
    }, 0);
  };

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
      const amount = Number(((parseFloat(prev.quantity) || 0) * effectiveRate).toFixed(0));
      return {
        ...prev,
        selected_addons: newSelected,
        amount: amount,
      };
    });
  };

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
      const amount = Number(((parseFloat(prev.quantity) || 0) * effectiveRate).toFixed(0));

      return {
        ...prev,
        selected_addons: newSelected,
        amount: amount,
      };
    });
  };

  const handleBillPriceTypeChange = (newType) => {
    if (!newType || newType === billPriceType) return;
    setBillPriceType(newType);

    if (formSelectedProduct) {
      const wholesaleRate = parseFloat(formSelectedProduct.pro_wholesale_price);
      const retailRate = parseFloat(formSelectedProduct.pro_sale_price) || parseFloat(formSelectedProduct.pro_baser_price) || 0;
      const defaultRate = (newType === 'Whole sale' && Number.isFinite(wholesaleRate) && wholesaleRate > 0)
        ? wholesaleRate
        : retailRate;

      setProductFormData(prev => {
        const addonsTotal = (prev.selected_addons || []).reduce(
          (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
          0
        );
        const effectiveRate = defaultRate + addonsTotal;
        const amount = Number(((parseFloat(prev.quantity) || 0) * effectiveRate).toFixed(0));
        return {
          ...prev,
          rate: defaultRate,
          amount: amount,
        };
      });
    }

    setProductTableData(prev => prev.map(p => {
      const wholesaleRate = parseFloat(p.product?.pro_wholesale_price ?? p.pro_wholesale_price);
      const retailRate = parseFloat(p.product?.pro_sale_price ?? p.pro_sale_price ?? p.pro_baser_price) || parseFloat(p.rate) || 0;
      const newGlassRate = (newType === 'Whole sale' && Number.isFinite(wholesaleRate) && wholesaleRate > 0)
        ? wholesaleRate
        : retailRate;
      const addonsTotal = (p.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const qty = parseFloat(p.quantity) || 0;
      const glassAmount = Number((qty * newGlassRate).toFixed(0));
      const addonsAmount = Number((qty * addonsTotal).toFixed(0));
      const effectiveRate = newGlassRate + addonsTotal;
      return {
        ...p,
        rate: newGlassRate,
        glass_rate: newGlassRate,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: Number((qty * effectiveRate).toFixed(0)),
      };
    }));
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
      return {
        ...p,
        selected_addons: newSelected,
        addons_rate: addonsTotal,
        glass_amount: glassAmount,
        addons_amount: addonsAmount,
        effective_rate: effectiveRate,
        amount: Number((qty * effectiveRate).toFixed(0)),
      };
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

      return {
        ...p,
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
      product: { ...generalProd, pro_title: defaultName },
      is_general: true,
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

  const moveProductRow = (index, direction) => {
    setProductTableData(prev => {
      const next = [...prev];
      const targetIndex = index + direction;
      if (targetIndex < 0 || targetIndex >= next.length) return prev;
      [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
      return next;
    });
  };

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
      const glassRate = parseFloat(updated.rate) || 0;
      const addonsTotal = (updated.selected_addons || []).reduce(
        (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
        0
      );
      const effectiveRate = glassRate + addonsTotal;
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

  // Handle product selection
  const handleProductSelect = (selectedProduct) => {
    setFormSelectedProduct(selectedProduct);

    if (selectedProduct) {
      const wholesaleRate = parseFloat(selectedProduct.pro_wholesale_price);
      const retailRate = parseFloat(selectedProduct.pro_sale_price) || parseFloat(selectedProduct.pro_baser_price) || 0;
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
        const amount = Number(((parseFloat(qty) || 0) * defaultRate).toFixed(0));

        return {
          ...prev,
          calc_width: calcW,
          calc_height: calcH,
          quantity: qty,
          rate: defaultRate,
          stock: 0,
          amount: amount,
          comments: '',
          selected_addons: []
        };
      });

      if (formSelectedStore?.storeid) {
        fetchStoreStock(formSelectedStore.storeid, selectedProduct.pro_id);
      }
    } else {
      setProductFormData({
        width_in: '',
        height_in: '',
        calc_width: '',
        calc_height: '',
        pieces: 1,
        quantity: 1,
        rate: 0,
        amount: 0,
        stock: 0,
        comments: '',
        selected_addons: []
      });
    }
  };

  // Fetch store-wise stock for a product
  const fetchStoreStock = async (storeId, productId) => {
    try {
      const res = await fetch(`/api/store-stock?store_id=${storeId}&pro_id=${productId}`);
      if (!res.ok) throw new Error('Failed to fetch store stock');
      const data = await res.json();

      let payload = data;
      if (payload && typeof payload === 'object') {
        payload = payload.data ?? payload.value ?? payload.stock ?? payload;
      }

      let stockQty = 0;
      if (typeof payload === 'number') {
        stockQty = payload;
      } else if (payload && typeof payload === 'object') {
        stockQty = Number(payload.current_stock ?? payload.stock ?? payload.quantity ?? 0);
      }

      setProductFormData(prev => ({
        ...prev,
        stock: Number.isFinite(stockQty) ? stockQty : 0
      }));
    } catch (err) {
      console.error('Error fetching store stock:', err);
      setProductFormData(prev => ({
        ...prev,
        stock: 0
      }));
    }
  };

  const handleQuantityChange = (newQuantity) => {
    const quantity = parseFloat(newQuantity) || 0;
    const glassRate = parseFloat(productFormData.rate) || 0;
    const addonsTotal = (productFormData.selected_addons || []).reduce(
      (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
      0
    );
    const effectiveRate = glassRate + addonsTotal;
    const amount = Number((quantity * effectiveRate).toFixed(0));

    setProductFormData(prev => ({
      ...prev,
      quantity: quantity,
      amount: amount
    }));
  };

  const handleRateChange = (newRate) => {
    const glassRate = parseFloat(newRate) || 0;
    const quantity = parseFloat(productFormData.quantity) || 0;
    const addonsTotal = (productFormData.selected_addons || []).reduce(
      (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
      0
    );
    const effectiveRate = glassRate + addonsTotal;
    const amount = Number((quantity * effectiveRate).toFixed(0));

    setProductFormData(prev => ({
      ...prev,
      rate: glassRate,
      amount: amount
    }));
  };

  const handleAddProductToTable = () => {
    if (!formSelectedProduct) {
      showSnackbar('Please select a product', 'error');
      return;
    }
    if (!formSelectedStore) {
      showSnackbar('Please select a store', 'error');
      return;
    }
    if (productFormData.quantity <= 0) {
      showSnackbar('Please enter a valid quantity', 'error');
      return;
    }
    if (productFormData.rate <= 0) {
      showSnackbar('Please enter a valid rate', 'error');
      return;
    }

    const w = productFormData.width_in;
    const h = productFormData.height_in;
    const cW = productFormData.calc_width;
    const cH = productFormData.calc_height;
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

    const qty = parseFloat(productFormData.quantity) || 0;
    const glassRate = parseFloat(productFormData.rate) || 0;
    const selectedAddons = Array.isArray(productFormData.selected_addons) ? [...productFormData.selected_addons] : [];
    const addonsTotal = selectedAddons.reduce(
      (sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0),
      0
    );
    const effectiveRate = glassRate + addonsTotal;
    const glassAmount = Number((qty * glassRate).toFixed(0));
    const addonsAmount = Number((qty * addonsTotal).toFixed(0));
    const netTotal = Number((qty * effectiveRate).toFixed(0));

    const newProduct = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      pro_id: formSelectedProduct.pro_id,
      pro_title: itemTitle,
      product: { ...formSelectedProduct, pro_title: itemTitle },
      is_general: isGeneral,
      storeid: formSelectedStore.storeid,
      store_name: formSelectedStore.store_name,
      width_in: w || '',
      height_in: h || '',
      calc_width: cW || '',
      calc_height: cH || '',
      pieces: pcs,
      size: sizeStr,
      comments: productFormData.comments || '',
      selected_addons: selectedAddons,
      addons_rate: addonsTotal,
      quantity: qty,
      rate: glassRate,
      glass_rate: glassRate,
      glass_amount: glassAmount,
      addons_amount: addonsAmount,
      effective_rate: effectiveRate,
      amount: netTotal,
      stock: productFormData.stock,
      formula: getProductFormula(formSelectedProduct, products, formulas),
      last_rate: lastChargedRate != null ? lastChargedRate : null
    };

    if (lastChargedRate != null && formSelectedProduct?.pro_id) {
      setRowLastRates(prev => ({
        ...prev,
        [formSelectedProduct.pro_id]: { last_rate: lastChargedRate }
      }));
    }

    setProductTableData(prev => [...prev, newProduct]);
    showSnackbar('Product added to table', 'success');

    setFormSelectedProduct(null);
    setProductFormData({
      width_in: '',
      height_in: '',
      calc_width: '',
      calc_height: '',
      pieces: 1,
      quantity: 1,
      rate: 0,
      amount: 0,
      stock: 0,
      comments: '',
      selected_addons: []
    });
  };

  const handleRemoveProductFromTable = (productId) => {
    setProductTableData(prev => prev.filter(item => item.id !== productId));
    showSnackbar('Product removed from table', 'success');
  };

  const calculateTotalAmount = () => {
    return productTableData.reduce((total, product) => total + product.amount, 0);
  };

  const calculateSubtotal = () => {
    const productTotal = calculateTotalAmount();
    const transportTotal = calculateTransportTotal();
    return productTotal + transportTotal;
  };

  const calculateGrandTotal = () => {
    const productTotal = calculateTotalAmount();
    const labour = parseFloat(paymentData.labour) || 0;
    const deliveryCharges = parseFloat(paymentData.deliveryCharges) || 0;
    const transportTotal = calculateTransportTotal();
    const totalDelivery = deliveryCharges + transportTotal;
    const discount = parseFloat(paymentData.discount) || 0;
    const fitterAmount = parseFloat(paymentData.fitterAmount) || 0;
    const hardwareAmount = parseFloat(paymentData.hardwareAmount) || 0;
    return productTotal + labour + totalDelivery + fitterAmount + hardwareAmount - discount;
  };

  const calculateBalance = () => {
    const grandTotal = calculateGrandTotal();
    const totalCashReceived = parseFloat(paymentData.totalCashReceived) || 0;
    return grandTotal - totalCashReceived;
  };

  const handlePaymentDataChange = (field, value) => {
    setPaymentData(prev => ({
      ...prev,
      [field]: value
    }));
  };

  // Auto-calculate total cash received when cash or bank changes
  useEffect(() => {
    const cash = parseFloat(paymentData.cash) || 0;
    const bank = parseFloat(paymentData.bank) || 0;
    const totalCashReceived = cash + bank;

    setPaymentData(prev => ({
      ...prev,
      totalCashReceived: totalCashReceived
    }));
  }, [paymentData.cash, paymentData.bank]);

  const handleSaveBill = async () => {
    try {
      if (!formSelectedCustomer) {
        showSnackbar('Please select a customer', 'error');
        return;
      }

      if (productTableData.length === 0) {
        showSnackbar('Please add at least one product', 'error');
        return;
      }

      if (!formSelectedStore) {
        showSnackbar('Please select a store', 'error');
        return;
      }

      const totalAmount = calculateTotalAmount();
      const grandTotal = calculateGrandTotal();
      const totalCashReceived = parseFloat(paymentData.totalCashReceived) || 0;

      if (totalAmount <= 0) {
        showSnackbar('Total amount must be greater than 0', 'error');
        return;
      }

      const transportTotal = calculateTransportTotal();
      const deliveryCharges = parseFloat(paymentData.deliveryCharges) || 0;
      const totalShippingAmount = transportTotal + deliveryCharges;

      const splitPayments = [];
      const cashAmount = parseFloat(paymentData.cash) || 0;
      const bankAmount = parseFloat(paymentData.bank) || 0;

      const effectiveCashAccount = resolveCashAccountForUser(customers);

      if (cashAmount > 0) {
        splitPayments.push({
          amount: cashAmount,
          payment_type: 'CASH',
          debit_account_id: effectiveCashAccount?.cus_id || null,
          credit_account_id: null,
          reference: 'Cash payment'
        });
      }

      if (bankAmount > 0 && paymentData.bankAccountId) {
        splitPayments.push({
          amount: bankAmount,
          payment_type: 'BANK_TRANSFER',
          debit_account_id: paymentData.bankAccountId,
          credit_account_id: null,
          reference: 'Bank payment'
        });
      }

      const selectedBankAccount = paymentData.bankAccountId
        ? bankAccounts.find(acc => acc.cus_id === paymentData.bankAccountId)
        : null;

      const saleData = {
        cus_id: formSelectedCustomer.cus_id,
        store_id: formSelectedStore.storeid,
        total_amount: grandTotal,
        discount: parseFloat(paymentData.discount) || 0,
        payment: totalCashReceived,
        payment_type: splitPayments.length > 0 ? splitPayments[0].payment_type : 'CASH',
        cash_payment: cashAmount,
        bank_payment: bankAmount,
        bank_title: selectedBankAccount?.cus_name || null,
        debit_account_id: paymentData.bankAccountId || null,
        credit_account_id: null,
        loader_id: null,
        shipping_amount: totalShippingAmount,
        labour_charges: parseFloat(paymentData.labour) || 0,
        fitting_charges: parseFloat(paymentData.fitterAmount) || 0,
        hardware_amount: parseFloat(paymentData.hardwareAmount) || 0,
        bill_type: 'QUOTATION',
        cutter_id: selectedCutterId || null,
        cutter_name: selectedCutter?.cutter_name || null,
        reference: (() => {
          let refStr = paymentData.notes ? `${paymentData.notes} [${billPriceType}]` : `[${billPriceType}]`;
          if (selectedCutter?.cutter_name) {
            refStr += ` [Cutter: ${selectedCutter.cutter_name}]`;
          }
          const fitAmt = parseFloat(paymentData.fitterAmount) || 0;
          if (fitAmt > 0) refStr += ` [Fitter Amount: Rs. ${fitAmt}]`;
          const hwAmt = parseFloat(paymentData.hardwareAmount) || 0;
          if (hwAmt > 0) refStr += ` [Hardware: Rs. ${hwAmt}]`;
          return refStr;
        })(),
        sale_details: productTableData.map((product, idx) => {
          const sNo = product.serial_no || (idx + 1);
          let baseSize = product.is_general
            ? (`General: ${product.pro_title || 'General Item'}` + (product.comments ? ` - ${product.comments}` : ''))
            : (product.size || (product.width_in && product.height_in ? `${product.width_in}"×${product.height_in}" (Avail: ${product.calc_width}"×${product.calc_height}") [${product.pieces || 1} pcs]` : ''));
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
            vehicle_no: String(sNo),
            qnty: product.quantity,
            unit: 'PCS',
            unit_rate: product.effective_rate ?? product.rate,
            total_amount: product.amount,
            discount: 0,
            cus_id: formSelectedCustomer.cus_id,
            size: finalSize,
            comments: product.comments || '',
            selected_addons: product.selected_addons || [],
            addons_rate: product.addons_rate || 0,
            glass_rate: product.glass_rate ?? product.rate,
            glass_amount: product.glass_amount ?? (product.quantity * product.rate),
            addons_amount: product.addons_amount ?? 0,
          };
        }),
        transport_details: transportOptions.map(transport => ({
          account_id: transport.accountId,
          amount: transport.amount,
          description: transport.description || 'Transport charges'
        })),
        split_payments: splitPayments,
        updated_by: 1
      };

      beginSaving(editSaleId ? 'Updating quotation...' : 'Saving quotation...');

      updateSaveStatus(editSaleId ? 'Updating quotation on server...' : 'Saving quotation to server...');
      const response = await fetch('/api/sales', {
        method: editSaleId ? 'PUT' : 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(editSaleId ? { ...saleData, id: editSaleId } : saleData),
      });

      if (response.ok) {
        const result = await response.json();
        const successMessage = editSaleId ? 'Quotation updated successfully!' : 'Quotation saved successfully!';
        showSnackbar(successMessage, 'success');

        setEditSaleId(null);

        const billDataForPrint = {
          sale_id: result.sale_id,
          cus_id: formSelectedCustomer.cus_id,
          total_amount: grandTotal,
          discount: parseFloat(paymentData.discount) || 0,
          payment: totalCashReceived,
          payment_type: splitPayments.length > 0 ? splitPayments[0].payment_type : 'CASH',
          cash_payment: cashAmount,
          bank_payment: bankAmount,
          bank_title: selectedBankAccount?.cus_name || null,
          shipping_amount: totalShippingAmount,
          bill_type: 'QUOTATION',
          reference: paymentData.notes || null,
          created_at: new Date().toISOString(),
          customer: formSelectedCustomer,
          sale_details: productTableData.map((product, index) => {
            const sNo = product.serial_no || (index + 1);
            let baseSize = product.is_general
              ? (`General: ${product.pro_title || 'General Item'}` + (product.comments ? ` - ${product.comments}` : ''))
              : (product.size || null);
            const addonItems = (product.selected_addons || []).map(a => {
              const name = a.name || a.addon?.name;
              const rate = parseFloat(a.sale_price !== undefined ? a.sale_price : (a.addon?.sale_price || a.rate || 0)) || 0;
              return rate > 0 ? `${name} @ ${rate}` : name;
            }).filter(Boolean);
            if (addonItems.length > 0 && (!baseSize || !baseSize.match(/\[(?:Ad-?Ons?|Addons?):/i))) {
              const addonsSummary = `[Ad-Ons: ${addonItems.join(', ')}]`;
              const commentMatch = baseSize ? baseSize.match(/\s*-\s*(.+)$/) : null;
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
              pro_id: product.pro_id,
              qnty: product.quantity,
              unit: 'PCS',
              unit_rate: product.rate,
              total_amount: product.amount,
              comments: product.comments || '',
              selected_addons: product.selected_addons || [],
              addons_rate: product.addons_rate || 0,
              addons_amount: product.addons_amount || 0,
              glass_rate: product.glass_rate || product.rate,
              glass_amount: product.glass_amount !== undefined ? product.glass_amount : (parseFloat(product.quantity || 0) * parseFloat(product.glass_rate || product.rate || 0)),
              size: finalSize,
              product: {
                pro_title: product.pro_title || 'N/A'
              }
            };
          }),
          labour: parseFloat(paymentData.labour) || 0,
          labour_charges: parseFloat(paymentData.labour) || 0,
          fitting_charges: parseFloat(paymentData.fitterAmount) || 0,
          hardware_amount: parseFloat(paymentData.hardwareAmount) || 0,
          notes: paymentData.notes || ''
        };
        updateSaveStatus('Generating quotation preview...');
        setCurrentBillData(billDataForPrint);

        setReceiptDialogOpen(true);

        setFormSelectedCustomer(null);
        setFormSelectedProduct(null);
        setFormSelectedStore(null);
        setProductTableData([]);
        setPaymentData({
          cash: 0,
          bank: 0,
          bankAccountId: '',
          totalCashReceived: 0,
          discount: 0,
          labour: 0,
          deliveryCharges: 0,
          fitterAmount: 0,
          hardwareAmount: 0,
          notes: ''
        });

        fetchData();
      } else {
        const errorData = await response.json();
        showSnackbar(errorData.error || `Failed to save quotation (${response.status})`, 'error');
      }
    } catch (error) {
      console.error('Error saving quotation:', error);
      showSnackbar(`Failed to save quotation: ${error.message}`, 'error');
    } finally {
      endSaving();
    }
  };

  const handleDelete = async (saleId) => {
    if (!confirm('Are you sure you want to delete this quotation?')) return;

    try {
      setListLoading(true);
      const response = await fetch(`/api/sales?id=${saleId}`, {
        method: 'DELETE',
      });

      if (response.ok) {
        showSnackbar('Quotation deleted successfully', 'success');
        fetchData();
      } else {
        const data = await response.json();
        showSnackbar(data.error || 'Failed to delete quotation', 'error');
      }
    } catch (error) {
      console.error('Error deleting quotation:', error);
      showSnackbar('Error deleting quotation', 'error');
    } finally {
      setListLoading(false);
    }
  };

  const handlePrintCopy = async (copyType, targetBill = null) => {
    setActiveReceiptCopy(copyType);
    const activeBill = targetBill || currentBillData;
    if (activeBill && !currentBillData) {
      setCurrentBillData(activeBill);
    }
    setTimeout(() => {
      const receiptPreview = document.getElementById('receipt-preview') || document.getElementById('printable-invoice-a4');
      const invoiceNo = activeBill?.sale_id || activeBill?.bill_number || 'quotation';
      if (receiptPreview) {
        printReceiptReport({
          element: receiptPreview,
          title: `Quotation #${invoiceNo} (${copyType} COPY)`,
          isThermal: false,
        });
      } else {
        handlePrintBill('A4', activeBill);
      }
    }, 150);
  };

  const handleSendWhatsApp = async (bill, elementId = 'receipt-preview') => {
    try {
      setIsSendingWhatsApp(true);
      const { captureElementToCanvas, formatWhatsAppPhone, resolveCustomerWhatsAppPhone } = await import('@/lib/whatsapp-local');

      let phone = formatWhatsAppPhone(bill?.customer?.cus_phone_no) ||
                  formatWhatsAppPhone(bill?.cus_phone_no) ||
                  formatWhatsAppPhone(bill?.customer_phone) ||
                  resolveCustomerWhatsAppPhone(bill?.customer);

      if (!phone) {
        const manual = window.prompt(
          'Customer phone is missing or invalid.\nEnter WhatsApp number (e.g. 0340-3051059):',
          bill?.customer?.cus_phone_no || bill?.cus_phone_no || ''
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

      const targetEl =
        document.getElementById(elementId) ||
        document.getElementById('receipt-preview') ||
        document.getElementById('printable-invoice-a4');

      if (!targetEl) {
        showSnackbar('Could not find quotation preview to capture image', 'error');
        return;
      }

      showSnackbar('Capturing quotation receipt and sending via Green-API...', 'info');
      const canvas = await captureElementToCanvas(targetEl);
      if (!canvas) {
        showSnackbar('Failed to capture receipt image', 'error');
        return;
      }

      const base64Image = canvas.toDataURL('image/png');
      const invoiceNo = bill?.sale_id || bill?.bill_number || bill?.quotation_no || '';
      const customerName = bill?.customer?.cus_name || '';
      const totalAmount = bill?.total_amount || 0;
      const totalBal = bill?.total_balance ?? bill?.customer_total_balance ?? (bill?.balance !== undefined ? bill.balance : null);

      let caption = `Assalam-o-Alaikum, here is your quotation #${invoiceNo} from Zain Traders Mandi Bahauddin. Thank you! Ph: 0302-2133218, 0347-7743218`;
      if (invoiceNo) caption += `\nQuotation #${invoiceNo}`;
      if (customerName) caption += `\nCustomer: ${customerName}`;
      if (totalAmount) caption += `\nBill Value: Rs. ${Math.round(Number(totalAmount) || 0).toLocaleString('en-US')}`;
      if (totalBal !== null && totalBal !== undefined) {
        caption += `\nTotal Balance: Rs. ${Math.round(Number(totalBal) || 0).toLocaleString('en-US')}`;
      }

      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          phone,
          image: base64Image,
          caption,
          bill_no: invoiceNo,
          customer_name: customerName,
          total_amount: totalAmount,
          current_bill: totalAmount,
          bill_balance: bill?.balance_amount ?? bill?.balance ?? 0,
          previous_balance: bill?.previous_balance ?? 0,
          total_balance: totalBal ?? 0,
        }),
      });

      const resData = await res.json();
      if (res.ok && resData.success) {
        showSnackbar(`📲 Quotation #${invoiceNo} sent successfully via Green-API to ${phone}!`, 'success');
      } else {
        showSnackbar(`❌ Green-API error: ${resData?.error || 'Failed to send WhatsApp message'}`, 'error');
      }
    } catch (err) {
      showSnackbar(`❌ WhatsApp error: ${err.message}`, 'error');
    } finally {
      setIsSendingWhatsApp(false);
    }
  };

  const handlePrintBill = (mode = 'A4', targetBill = null) => {
    try {
      const actualMode = mode === 'THERMAL' ? 'THERMAL' : 'A4';
      const isThermal = actualMode === 'THERMAL';
      const activeBill = targetBill || currentBillData;

      if (!activeBill) {
        showSnackbar('No quotation data to print', 'error');
        return;
      }

      if (targetBill || !currentBillData) {
        setCurrentBillData(activeBill);
      }

      setTimeout(() => {
        const container = isThermal
          ? document.getElementById('printable-invoice-thermal')
          : (document.getElementById('receipt-preview') || document.getElementById('printable-invoice-a4'));

        if (container) {
          printReceiptReport({
            element: container,
            title: isThermal ? `Thermal #${activeBill.sale_id || ''}` : `Quotation #${activeBill.sale_id || ''}`,
            isThermal,
          });
        } else {
          window.print();
        }
      }, 150);
    } catch (e) {
      console.error('Print error:', e);
      showSnackbar('Failed to open print dialog', 'error');
    }
  };

  const loadQuotationDetails = async (sale) => {
    try {
      const res = await fetch(`/api/sales?id=${sale.sale_id}`);
      if (!res.ok) return sale;
      const data = await res.json();
      return Array.isArray(data) ? data[0] : data;
    } catch {
      return sale;
    }
  };

  const handleViewReceipt = async (sale) => {
    const full = await loadQuotationDetails(sale);
    setCurrentBillData(full);
    setReceiptDialogOpen(true);
  };

  const handlePrintFromList = async (sale, mode = 'A4') => {
    const full = await loadQuotationDetails(sale);
    setCurrentBillData(full);
    setTimeout(() => handlePrintBill(mode, full), 300);
  };

  const handleSendWhatsAppFromList = async (sale) => {
    try {
      const full = await loadQuotationDetails(sale);
      setCurrentBillData(full);
      setReceiptDialogOpen(true);
      setTimeout(() => {
        handleSendWhatsApp(full, 'receipt-preview');
      }, 400);
    } catch (err) {
      showSnackbar(`❌ Failed to prepare quotation: ${err.message}`, 'error');
    }
  };

  const clearFilters = () => {
    setSearchTerm('');
    setFilterCustomer('');
    setFilterStore('');
    setFilterPaymentType('');
    setFilterMinAmount('');
    setFilterMaxAmount('');
    setFilterBalanceStatus('');
    setDateFrom('');
    setDateTo('');
  };

  // Customer creation functions
  const handleOpenCustomerPopup = () => {
    setCustomerPopupOpen(true);
  };

  const handleCloseCustomerPopup = () => {
    setCustomerPopupOpen(false);
    setNewCustomer({
      cus_name: '',
      cus_phone_no: '',
      cus_phone_no2: '',
      cus_reference: '',
      cus_account_info: '',
      other: '',
      cus_category: '',
      cus_type: '',
      cus_balance: 0,
      CNIC: '',
      NTN_NO: '',
      name_urdu: '',
      city_id: ''
    });
  };

  const handleCreateCustomer = async () => {
    if (!newCustomer.cus_name?.trim()) {
      showSnackbar('Customer name is required', 'error');
      return;
    }
    if (!newCustomer.cus_phone_no?.trim()) {
      showSnackbar('Phone number is required', 'error');
      return;
    }

    try {
      const defaultCatId = customerCategories[0]?.cus_cat_id || 1;
      const defaultTypeId = customerTypes[0]?.cus_type_id || 1;
      const defaultCityId = cities[0]?.city_id || null;

      const customerData = {
        cus_name: newCustomer.cus_name.trim(),
        cus_phone_no: newCustomer.cus_phone_no.trim(),
        cus_phone_no2: (newCustomer.cus_phone_no2 || '').trim(),
        cus_address: (newCustomer.cus_address || '').trim() || 'Mandi Bahauddin',
        cus_reference: (newCustomer.cus_reference || '').trim(),
        cus_account_info: (newCustomer.cus_account_info || '').trim(),
        other: (newCustomer.other || '').trim(),
        cus_category: newCustomer.cus_category ? parseInt(newCustomer.cus_category, 10) : defaultCatId,
        cus_type: newCustomer.cus_type ? parseInt(newCustomer.cus_type, 10) : defaultTypeId,
        cus_balance: parseFloat(newCustomer.cus_balance) || 0,
        CNIC: (newCustomer.CNIC || '').trim(),
        NTN_NO: (newCustomer.NTN_NO || '').trim(),
        name_urdu: (newCustomer.name_urdu || '').trim(),
        city_id: newCustomer.city_id ? parseInt(newCustomer.city_id, 10) : defaultCityId
      };

      const response = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(customerData),
      });

      if (response.ok) {
        const createdCustomer = await response.json();
        showSnackbar('Customer created successfully', 'success');
        handleCloseCustomerPopup();

        const newCustObj = createdCustomer?.customer || createdCustomer?.data || createdCustomer;
        if (newCustObj?.cus_id) {
          setCustomers(prev => [newCustObj, ...prev]);
          setFormSelectedCustomer(newCustObj);
        } else {
          const updatedRes = await fetch('/api/customers?dropdown=true');
          if (updatedRes.ok) {
            const updatedData = await updatedRes.json();
            const list = updatedData.value || updatedData;
            setCustomers(Array.isArray(list) ? list : []);
            const found = (Array.isArray(list) ? list : []).find(c => c.cus_name === customerData.cus_name);
            if (found) setFormSelectedCustomer(found);
          }
        }
      } else {
        const errorData = await response.json();
        showSnackbar(errorData.error || errorData.message || 'Error creating customer', 'error');
      }
    } catch (error) {
      console.error('Error creating customer:', error);
      showSnackbar('Error creating customer', 'error');
    }
  };

  if (listLoading && sales.length === 0) {
    return (
      <DashboardLayout>
        <Box sx={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 2 }}>
          <CircularProgress size={48} sx={{ color: BRAND.supporting.periwinkle }} />
          <Typography color="text.secondary">Loading quotations...</Typography>
        </Box>
      </DashboardLayout>
    );
  }

  // Render Create View
  const renderCreateView = () => (
    <DashboardLayout>
      <SaveProgressBackdrop
        open={savingQuotation}
        message={saveStatusMessage}
        subMessage="Do not close or refresh until the quotation is saved and the preview is ready"
      />
      <Container maxWidth={false} sx={{ py: { xs: 2, md: 2.5 }, px: { xs: 1, sm: 2 } }}>
        <Stack spacing={2.5}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 2 }}>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
              <IconButton
                onClick={() => setCurrentView('list')}
                sx={{
                  bgcolor: BRAND.supporting.periwinkle,
                  color: '#fff',
                  borderRadius: 2,
                  '&:hover': { bgcolor: '#4a57d4', transform: 'scale(1.04)' },
                  transition: 'all 0.2s ease',
                }}
              >
                <ArrowBackIcon />
              </IconButton>
              <Box>
                <Typography variant="h5" sx={{ fontWeight: 800, color: '#1e293b' }}>
                  {editSaleId ? 'Edit Quotation' : 'Create Quotation'}
                </Typography>
                <Typography variant="body2" sx={{ color: '#64748b' }}>
                  Price estimate only — no stock or ledger impact until converted to sale
                </Typography>
              </Box>
            </Box>
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
              {editSaleId && (
                <>
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<ReceiptLongIcon />}
                    onClick={() => router.push(`/dashboard/sales?view=create&quotationId=${editSaleId}`)}
                    sx={{
                      bgcolor: BRAND.primary.green,
                      fontWeight: 700,
                      textTransform: 'none',
                      borderRadius: 2,
                      '&:hover': { bgcolor: '#047857' }
                    }}
                  >
                    Convert to Sale
                  </Button>
                  <Button
                    variant="contained"
                    size="small"
                    startIcon={<ShoppingCartIcon />}
                    onClick={() => router.push(`/dashboard/orders?view=create&quotationId=${editSaleId}`)}
                    sx={{
                      bgcolor: '#0284c7',
                      fontWeight: 700,
                      textTransform: 'none',
                      borderRadius: 2,
                      '&:hover': { bgcolor: '#0369a1' }
                    }}
                  >
                    Convert to Order
                  </Button>
                </>
              )}
              <Button
                variant="outlined"
                startIcon={<AddIcon />}
                onClick={handleOpenCustomerPopup}
                sx={{
                  borderColor: BRAND.supporting.periwinkle,
                  color: BRAND.text.periwinkle,
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: 2,
                  '&:hover': { borderColor: '#4a57d4', bgcolor: BRAND.tint.periwinkle },
                }}
              >
                New Customer
              </Button>
            </Box>
          </Box>

          <Card sx={QUOTE_PAGE_CARD_SX}>
            <CardContent sx={{ p: { xs: 2, md: 2.5 } }}>
              {/* Top Filter Bar: Customer Type */}
              <Box sx={{ mb: 2, p: 2, bgcolor: BRAND.tint.periwinkle, borderRadius: 2, border: '1px solid #c7d2fe', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 2 }}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                  <Typography variant="body2" sx={{ fontWeight: 'bold', color: 'text.primary', whiteSpace: 'nowrap' }}>
                    Customer Type:
                  </Typography>
                  <Autocomplete
                    size="small"
                    sx={{ minWidth: 300 }}
                    options={customerTypes || []}
                    getOptionLabel={(option) => option.cus_type_title || ''}
                    filterOptions={createUniversalFilter((o) => [o?.cus_type_title])}
                    value={selectedCustomerTypeFilter}
                    onChange={(event, newValue) => {
                      setSelectedCustomerTypeFilter(newValue);
                    }}
                    isOptionEqualToValue={(option, value) => option.cus_type_id === value?.cus_type_id}
                    autoSelect={true}
                    autoHighlight={true}
                    openOnFocus={true}
                    selectOnFocus={true}
                    onKeyDown={(e) => {
                      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
                        e.preventDefault();
                        setTimeout(() => {
                          const customerInput = document.getElementById('customer-search-dropdown-input');
                          if (customerInput) {
                            customerInput.focus();
                          }
                        }, 50);
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        placeholder="All Customer Types"
                        variant="outlined"
                        sx={{
                          bgcolor: 'white',
                          minWidth: 300,
                          '& .MuiInputBase-input': {
                            fontWeight: 'bold',
                            color: 'black'
                          }
                        }}
                      />
                    )}
                  />
                </Box>
              </Box>

              {/* First Row - Customer, Bill Type, Cutter, Date, Reference */}
              <Grid container spacing={2} sx={{ mb: 2, alignItems: 'flex-end' }}>
                <Grid item xs={12} md={3.2}>
                  <Box sx={{ position: 'relative' }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, flexWrap: 'wrap', gap: 0.5 }}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                        <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary' }}>
                          CUSTOMER
                        </Typography>
                        <Button
                          size="small"
                          variant="text"
                          startIcon={<AddIcon sx={{ fontSize: 13 }} />}
                          onClick={handleOpenCustomerPopup}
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
                        <Typography variant="body2" sx={{
                          fontWeight: 'bold',
                          color: 'white',
                          fontSize: '0.875rem',
                          bgcolor: 'success.main',
                          px: 1.5,
                          py: 0.5,
                          borderRadius: 1
                        }}>
                          Balance: {formSelectedCustomer.cus_balance ? fmtAmt(formSelectedCustomer.cus_balance) : '0.00'}
                        </Typography>
                      )}
                    </Box>
                    <Autocomplete
                      fullWidth
                      size="small"
                      sx={{ 
                        minWidth: 260,
                        '& .MuiAutocomplete-popupIndicator': { color: 'white' },
                        '& .MuiAutocomplete-clearIndicator': { color: 'white' }
                      }}
                      onKeyDown={(e) => {
                        if ((e.key === 'Tab' || e.key === 'Enter') && !e.shiftKey) {
                          e.preventDefault();
                          const productInput = document.getElementById('product-select-dropdown-input');
                          if (productInput) {
                            productInput.focus();
                          } else {
                            const fallbackInput = document.querySelector('input[placeholder*="Select product"]');
                            if (fallbackInput) fallbackInput.focus();
                          }
                        }
                      }}
                      options={customers.filter(customer => {
                        if (!isCustomerAccount(customer, customerCategories)) return false;
                        if (selectedCustomerTypeFilter) {
                          return matchesCustomerType(customer, selectedCustomerTypeFilter);
                        }
                        return true;
                      })}
                      getOptionLabel={(option) => option.cus_name || ''}
                      ListboxProps={{ sx: { maxHeight: 180 } }}
                      filterOptions={filterCustomerDropdown}
                      value={formSelectedCustomer}
                      onChange={(event, newValue) => setFormSelectedCustomer(newValue)}
                      isOptionEqualToValue={(option, value) => option.cus_id === value?.cus_id}
                      autoSelect={true}
                      autoHighlight={true}
                      openOnFocus={true}
                      selectOnFocus={true}
                      renderOption={(props, option) => {
                        const { key, ...optionProps } = props;
                        return (
                          <Box component="li" key={option.cus_id} {...optionProps}>
                            <Box sx={{ display: 'flex', flexDirection: 'column', py: 0.5 }}>
                              <Typography variant="body1" sx={{ fontWeight: 'bold', fontSize: '1rem' }}>{option.cus_name}</Typography>
                              <Typography variant="body2" sx={{ fontSize: '0.8rem' }} color="text.secondary">
                                {[option.cus_phone_no, option.cus_address, option.city?.city_name, option.cus_reference].filter(Boolean).join(' • ')}
                              </Typography>
                            </Box>
                          </Box>
                        );
                      }}
                      renderInput={(params) => (
                        <TextField
                          {...params}
                          id="customer-search-dropdown-input"
                          fullWidth
                          placeholder="Search by name, phone, address, city, reference..."
                          onFocus={(e) => e.target.select()}
                          sx={{
                            bgcolor: BRAND.supporting.periwinkle,
                            minWidth: 260,
                            borderRadius: 1,
                            '& .MuiOutlinedInput-root': {
                              fontSize: '1rem',
                              color: 'white !important',
                              WebkitTextFillColor: 'white !important',
                              '& fieldset': { borderColor: '#4a57d4', borderWidth: '2px' },
                              '&:hover fieldset': { borderColor: '#3b44b8' },
                              '&.Mui-focused fieldset': { borderColor: '#3b44b8' },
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
                </Grid>
                <Grid item xs={12} md={1.8}>
                  <Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary' }}>
                        BILL TYPE
                      </Typography>
                      <Chip
                        size="small"
                        label={billPriceType === 'Whole sale' ? 'Wholesale Rate' : 'Retail Rate'}
                        sx={{
                          height: 18,
                          fontSize: '0.62rem',
                          fontWeight: 800,
                          bgcolor: billPriceType === 'Whole sale' ? '#fef3c7' : '#ecfdf5',
                          color: billPriceType === 'Whole sale' ? '#92400e' : '#065f46',
                          border: billPriceType === 'Whole sale' ? '1px solid #fde68a' : '1px solid #a7f3d0'
                        }}
                      />
                    </Box>
                    <Select
                      fullWidth
                      size="small"
                      value={billPriceType}
                      onChange={(e) => handleBillPriceTypeChange(e.target.value)}
                      sx={{ bgcolor: 'white', height: 40 }}
                    >
                      <MenuItem value="Retail">🏷️ Retail</MenuItem>
                      <MenuItem value="Whole sale">📦 Whole sale</MenuItem>
                    </Select>
                  </Box>
                </Grid>
                <Grid item xs={12} md={2.5}>
                  <Box>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1 }}>
                      <Typography variant="body2" sx={{ fontWeight: 'medium', color: 'text.secondary' }}>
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
                    <Select
                      fullWidth
                      size="small"
                      value={selectedCutterId || ''}
                      onChange={(e) => {
                        const cId = e.target.value;
                        setSelectedCutterId(cId);
                        const c = cutters.find(x => x.cutter_id === cId);
                        setSelectedCutter(c || null);
                      }}
                      displayEmpty
                      sx={{ bgcolor: 'white', height: 40, fontWeight: 600 }}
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
                  </Box>
                </Grid>
                <Grid item xs={12} md={2.2}>
                  <Box>
                    <Typography variant="body2" sx={{ mb: 1, fontWeight: 'medium', color: 'text.secondary' }}>
                      DATE:
                    </Typography>
                    <TextField
                      fullWidth
                      type="date"
                      size="small"
                      defaultValue={new Date().toISOString().split('T')[0]}
                      onFocus={(e) => e.target.select()}
                      sx={{ bgcolor: 'white', height: 40 }}
                    />
                  </Box>
                </Grid>
                <Grid item xs={12} md={2.3}>
                  <Box>
                    <Typography variant="body2" sx={{ mb: 1, fontWeight: 'medium', color: 'text.secondary' }}>
                      REFERENCE
                    </Typography>
                    <TextField
                      fullWidth
                      size="small"
                      sx={{ bgcolor: 'white', height: 40 }}
                      value={paymentData.notes || ''}
                      onChange={(e) => setPaymentData(prev => ({ ...prev, notes: e.target.value }))}
                      onFocus={(e) => e.target.select()}
                    />
                  </Box>
                </Grid>
              </Grid>

              {/* Product entry — single aligned row */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(200px, 2.2fr) 80px 80px 52px 75px 88px 90px 90px 92px 44px',
                  gap: 1.25,
                  alignItems: 'end',
                  mb: 1.25,
                  p: { xs: 1.5, md: 2 },
                  borderRadius: 2,
                  border: '1px solid #e2e8f0',
                  bgcolor: '#fafbfc',
                  overflowX: 'auto',
                  minWidth: 0,
                  width: '100%',
                }}
              >
                <Box sx={{ minWidth: { sm: 160 } }}>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0, overflow: 'hidden' }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
                        SELECT PRODUCT
                      </Typography>
                      {formSelectedProduct?.formula && (
                        <Tooltip title={formSelectedProduct.formula.description || formSelectedProduct.formula.name}>
                          <Chip
                            size="small"
                            label={`📐 ${formSelectedProduct.formula.name}`}
                            sx={{
                              height: 18,
                              fontSize: '0.62rem',
                              fontWeight: 800,
                              bgcolor: '#eff6ff',
                              color: '#1d4ed8',
                              borderRadius: '3px',
                              maxWidth: 130,
                              '& .MuiChip-label': { overflow: 'hidden', textOverflow: 'ellipsis', px: 0.5 }
                            }}
                          />
                        </Tooltip>
                      )}
                    </Box>
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
                      <Button
                        size="small"
                        variant="text"
                        startIcon={<AddIcon sx={{ fontSize: 13 }} />}
                        onClick={() => setShowAddProductModal(true)}
                        sx={{ p: 0, minWidth: 'auto', fontSize: '0.72rem', fontWeight: 700, color: '#1A55E3', textTransform: 'none' }}
                      >
                        Add Product
                      </Button>
                      <Button
                        size="small"
                        variant="text"
                        component="a"
                        href="/dashboard/products"
                        target="_blank"
                        rel="noopener noreferrer"
                        sx={{ p: 0, minWidth: 'auto', fontSize: '0.7rem', fontWeight: 600, color: '#64748b', textTransform: 'none', '&:hover': { color: '#1A55E3' } }}
                      >
                        Products Page ↗
                      </Button>
                    </Box>
                  </Box>
                  <Autocomplete
                    size="small"
                    fullWidth
                    options={products || []}
                    getOptionLabel={(option) => option.pro_title || ''}
                    ListboxProps={{ sx: { maxHeight: 180 } }}
                    filterOptions={filterProductDropdown}
                    renderOption={(props, option) => {
                      const { key, ...optionProps } = props;
                      return (
                        <li key={key} {...optionProps}>
                          <Typography sx={{ fontWeight: 500, fontSize: '0.875rem' }}>{option.pro_title}</Typography>
                        </li>
                      );
                    }}
                    value={formSelectedProduct}
                    onChange={(event, newValue) => handleProductSelect(newValue)}
                    isOptionEqualToValue={(option, value) => option.pro_id === value?.pro_id}
                    autoSelect
                    autoHighlight
                    openOnFocus
                    selectOnFocus
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && formSelectedProduct) {
                        e.preventDefault();
                        document.getElementById('quote-width-input')?.focus();
                      }
                    }}
                    renderInput={(params) => (
                      <TextField
                        {...params}
                        id="product-select-dropdown-input"
                        placeholder={products.length === 0 ? 'No products' : 'Select product'}
                        onFocus={(e) => e.target.select()}
                        sx={{
                          bgcolor: 'white',
                          '& .MuiOutlinedInput-root': { height: 40 },
                          '& .MuiInputBase-input': { fontWeight: formSelectedProduct ? 700 : 500, fontSize: '0.875rem' },
                        }}
                      />
                    )}
                    disabled={products.length === 0}
                  />
                </Box>

                {/* WIDTH (IN) */}
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
                      WIDTH (IN)
                    </Typography>
                    {productFormData.calc_width ? (
                      <Typography variant="caption" sx={{ fontWeight: 800, color: '#15803d', fontSize: '0.7rem' }}>
                        → {productFormData.calc_width}&quot;
                      </Typography>
                    ) : null}
                  </Box>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="quote-width-input"
                    placeholder="W"
                    value={productFormData.width_in ?? ''}
                    onChange={(e) => handleDimensionChange('width_in', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any', min: 0 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        document.getElementById('quote-height-input')?.focus();
                      }
                    }}
                    sx={{
                      bgcolor: 'white',
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 700, textAlign: 'center', px: 0.5 },
                    }}
                  />
                </Box>

                {/* HEIGHT (IN) */}
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
                      HEIGHT (IN)
                    </Typography>
                    {productFormData.calc_height ? (
                      <Typography variant="caption" sx={{ fontWeight: 800, color: '#15803d', fontSize: '0.7rem' }}>
                        → {productFormData.calc_height}&quot;
                      </Typography>
                    ) : null}
                  </Box>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="quote-height-input"
                    placeholder="H"
                    value={productFormData.height_in ?? ''}
                    onChange={(e) => handleDimensionChange('height_in', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any', min: 0 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        document.getElementById('quote-pieces-input')?.focus();
                      }
                    }}
                    sx={{
                      bgcolor: 'white',
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 700, textAlign: 'center', px: 0.5 },
                    }}
                  />
                </Box>

                {/* PCS */}
                <Box>
                  <Typography variant="caption" sx={{ mb: 0.75, display: 'block', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
                    PCS
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="quote-pieces-input"
                    placeholder="Pcs"
                    value={productFormData.pieces ?? 1}
                    onChange={(e) => handleDimensionChange('pieces', e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 1, min: 1 }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === 'Tab') {
                        e.preventDefault();
                        document.getElementById('quote-qty-input')?.focus();
                      }
                    }}
                    sx={{
                      bgcolor: 'white',
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 700, textAlign: 'center', px: 0.5 },
                    }}
                  />
                </Box>

                {/* QTY (SQ FT) */}
                <Box>
                  <Typography variant="caption" sx={{ mb: 0.75, display: 'block', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
                    QTY (SQ FT)
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="quote-qty-input"
                    value={productFormData.quantity}
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        document.getElementById('quote-rate-input')?.focus();
                      }
                    }}
                    sx={{
                      bgcolor: 'white',
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 700, textAlign: 'center', px: 0.5 },
                    }}
                  />
                </Box>

                {/* SALE RATE */}
                <Box>
                  <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.75 }}>
                    <Typography variant="caption" sx={{ display: 'block', fontWeight: 700, color: '#64748b', letterSpacing: '0.04em' }}>
                      SALE RATE
                    </Typography>
                    <Chip
                      size="small"
                      label={billPriceType === 'Whole sale' ? 'Wholesale' : 'Retail'}
                      sx={{
                        height: 15,
                        fontSize: '0.58rem',
                        fontWeight: 800,
                        bgcolor: billPriceType === 'Whole sale' ? '#fef3c7' : '#ecfdf5',
                        color: billPriceType === 'Whole sale' ? '#92400e' : '#065f46',
                        px: 0.25
                      }}
                    />
                  </Box>
                  <TextField
                    fullWidth
                    size="small"
                    type="number"
                    id="quote-rate-input"
                    value={productFormData.rate}
                    onChange={(e) => handleRateChange(e.target.value)}
                    onFocus={(e) => e.target.select()}
                    inputProps={{ step: 'any' }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddProductToTable();
                      }
                    }}
                    sx={{
                      bgcolor: 'white',
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 700, textAlign: 'right', px: 1 },
                    }}
                  />
                </Box>

                {/* GLASS TOTAL */}
                <Box>
                  <Typography variant="caption" sx={{ mb: 0.75, display: 'block', fontWeight: 700, color: '#166534', letterSpacing: '0.04em' }}>
                    GLASS TOTAL
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    value={getLiveRowTotals().liveGlassTotal}
                    disabled
                    sx={{
                      bgcolor: '#f0fdf4',
                      border: '1px solid #bbf7d0',
                      borderRadius: 1,
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 800, textAlign: 'right', color: '#166534 !important', WebkitTextFillColor: '#166534 !important' },
                    }}
                  />
                </Box>

                {/* AD ON'S TOTAL */}
                <Box>
                  <Typography variant="caption" sx={{ mb: 0.75, display: 'block', fontWeight: 700, color: '#065f46', letterSpacing: '0.04em' }}>
                    AD ON&apos;S TOTAL
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    value={getLiveRowTotals().liveAddonsTotal}
                    disabled
                    sx={{
                      bgcolor: '#ecfdf5',
                      border: '1px solid #a7f3d0',
                      borderRadius: 1,
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 800, textAlign: 'right', color: '#065f46 !important', WebkitTextFillColor: '#065f46 !important' },
                    }}
                  />
                </Box>

                {/* NET TOTAL */}
                <Box>
                  <Typography variant="caption" sx={{ mb: 0.75, display: 'block', fontWeight: 800, color: '#0f172a', letterSpacing: '0.04em' }}>
                    NET TOTAL
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    value={getLiveRowTotals().liveNetTotal}
                    disabled
                    sx={{
                      bgcolor: '#f8fafc',
                      border: '1px solid #0f172a',
                      borderRadius: 1,
                      '& .MuiOutlinedInput-root': { height: 40 },
                      '& .MuiInputBase-input': { fontWeight: 900, textAlign: 'right', color: '#0f172a !important', WebkitTextFillColor: '#0f172a !important' },
                    }}
                  />
                </Box>

                {/* Add button */}
                <Box>
                  <Typography variant="caption" sx={{ mb: 0.75, display: 'block', fontWeight: 700, color: 'transparent', userSelect: 'none' }}>
                    .
                  </Typography>
                  <Button
                    id="add-product-btn"
                    variant="contained"
                    onClick={handleAddProductToTable}
                    sx={{
                      bgcolor: BRAND.supporting.periwinkle,
                      color: 'white',
                      minWidth: 44,
                      width: 44,
                      height: 40,
                      p: 0,
                      borderRadius: 1.5,
                      fontWeight: 800,
                      fontSize: '1.35rem',
                      lineHeight: 1,
                      boxShadow: 'none',
                      '&:hover': { bgcolor: '#4a57d4', boxShadow: '0 2px 8px rgba(94,110,237,0.35)' },
                    }}
                  >
                    +
                  </Button>
                </Box>
              </Box>

              {/* Row 3 - Particular Comments & Associated Ad-ons */}
              <Box
                sx={{
                  display: 'flex',
                  gap: 2,
                  alignItems: 'center',
                  mb: 2,
                  p: 1.5,
                  bgcolor: '#ffffff',
                  borderRadius: 2,
                  border: '1px solid #e2e8f0',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.03)'
                }}
              >
                <Box sx={{ flex: '1 1 50%', minWidth: 260 }}>
                  <Typography variant="caption" sx={{ mb: 0.5, display: 'block', fontWeight: 700, color: '#475569', letterSpacing: '0.04em' }}>
                    COMMENTS / CUTTING DETAILS
                  </Typography>
                  <TextField
                    fullWidth
                    size="small"
                    placeholder="Enter remarks/comments for this particular (e.g. Corner Polish, Beveling 1 inch, Front Window)"
                    value={productFormData.comments}
                    onChange={(e) => setProductFormData(prev => ({ ...prev, comments: e.target.value }))}
                    sx={{
                      bgcolor: '#fafafa',
                      '& .MuiInputBase-input': {
                        fontSize: '0.85rem',
                        py: '7px'
                      }
                    }}
                  />
                </Box>

                {/* Associated Add-ons Chips */}
                {formSelectedProduct && (
                  <Box sx={{ flex: '1 1 50%', minWidth: 260 }}>
                    <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
                      <Typography variant="caption" sx={{ fontWeight: 700, color: '#475569', letterSpacing: '0.04em' }}>
                        ASSOCIATED AD ON&apos;S ({formSelectedProduct.pro_title?.toUpperCase()})
                      </Typography>
                      {productFormData.selected_addons.length > 0 && (
                        <Typography variant="caption" sx={{ fontWeight: 700, color: '#059669', fontSize: '0.75rem' }}>
                          +{productFormData.selected_addons.reduce((sum, a) => sum + (parseFloat(a.sale_price || a.addon?.sale_price || 0) || 0), 0)} PKR/sqft
                        </Typography>
                      )}
                    </Box>
                    <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.75, alignItems: 'center' }}>
                      {(() => {
                        const rawAddons = formSelectedProduct.addons || formSelectedProduct.associated_addons || formSelectedProduct.product_addons || [];
                        const linkedAddons = rawAddons.map(pa => {
                          const base = pa.addon || pa;
                          if (!base) return null;
                          return {
                            ...base,
                            id: base.id || pa.addon_id || pa.id,
                            sale_price: (pa.sale_price !== null && pa.sale_price !== undefined) ? pa.sale_price : (base.sale_price || 0)
                          };
                        }).filter(Boolean);
                        const allAddons = linkedAddons;

                        if (allAddons.length === 0) {
                          return (
                            <Typography variant="caption" sx={{ color: 'text.secondary', fontStyle: 'italic' }}>
                              No ad-ons linked to this product (link ad-ons in Products → Edit)
                            </Typography>
                          );
                        }

                        return (
                          <>
                            {allAddons.map(addon => {
                              const addonId = addon.id || addon.addon_id;
                              const isSelected = (productFormData.selected_addons || []).some(a => (a.id || a.addon_id) === addonId);
                              const sel = (productFormData.selected_addons || []).find(a => (a.id || a.addon_id) === addonId);
                              const price = sel?.sale_price !== undefined ? sel.sale_price : (addon.sale_price ?? addon.addon?.sale_price ?? 0);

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
                                      ✓ {addon.name || addon.addon?.name || 'Ad-on'}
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
                                  label={`+ ${addon.name || addon.addon?.name || 'Ad-on'} (PKR ${price})`}
                                  onClick={() => toggleProductAddon(addon)}
                                  sx={{
                                    cursor: 'pointer',
                                    fontWeight: 700,
                                    fontSize: '0.75rem',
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
                          </>
                        );
                      })()}
                    </Box>
                  </Box>
                )}
              </Box>

              {/* Product Table Header with Switch Toolbar */}
              <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1, px: 0.5, flexWrap: 'wrap', gap: 1 }}>
                <Typography variant="subtitle2" sx={{ fontWeight: 800, color: '#1e293b', fontSize: '0.9rem' }}>
                  Quotation Items ({productTableData.length})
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
                        color="primary"
                      />
                    }
                    label={
                      <Typography variant="caption" sx={{ fontWeight: 800, color: isManualCalcSize ? '#4a57d4' : '#64748b', userSelect: 'none' }}>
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
                    <TableRow sx={{ bgcolor: BRAND.supporting.periwinkle, '& th': { bgcolor: `${BRAND.supporting.periwinkle} !important` } }}>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 55 }} align="center">S#</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 140 }}>Product</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 140 }}>Comments</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 135 }} align="center">Entered Size (W×H)</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 65 }} align="center">Pcs</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', minWidth: 135 }} align="center">Calc / Avail (W×H)</TableCell>
                      <TableCell sx={{ fontWeight: 'bold', py: 1, color: 'white', width: 95 }} align="center">Qty (Sq Ft)</TableCell>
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
                        <TableCell colSpan={15} align="center" sx={{ py: 4 }}>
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
                              outline: activeRowId === product.id ? '2px solid #5e6eed' : 'none',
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
                            <TableCell sx={{ py: 1, fontWeight: 700 }}>
                              {(product.is_general || product.pro_id === 3 || product.pro_title?.toLowerCase().includes('general product')) ? (
                                <TextField
                                  size="small"
                                  value={product.pro_title || ''}
                                  placeholder="Enter custom product name..."
                                  onChange={(e) => updateRowTitle(product.id, e.target.value)}
                                  onFocus={(e) => {
                                    e.target.select();
                                    setActiveRowId(product.id);
                                  }}
                                  inputProps={{ ...gridNavProps(index, 'pro_title') }}
                                  sx={{
                                    width: '100%',
                                    minWidth: 150,
                                    '& .MuiInputBase-input': {
                                      padding: '4px 8px',
                                      fontWeight: 700,
                                      fontSize: '0.875rem',
                                      color: '#5e6eed',
                                      bgcolor: 'rgba(255,255,255,0.9)',
                                      border: '1px solid #818cf8',
                                      borderRadius: '4px'
                                    }
                                  }}
                                />
                              ) : (
                                product.pro_title
                              )}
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
                                inputProps={{ min: 1, ...gridNavProps(index, 'pieces') }}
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
                                const rowLastInfo = rowLastRates[product.pro_id] || (product.last_rate != null ? { last_rate: product.last_rate } : null);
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
                                      sx={{
                                        width: 90,
                                        '& .MuiInputBase-input': {
                                          padding: '5px 6px',
                                          textAlign: 'right',
                                          fontWeight: 'bold',
                                          fontSize: '0.95rem'
                                        }
                                      }}
                                      inputProps={{ min: 0, step: 'any', ...gridNavProps(index, 'rate') }}
                                    />
                                    {product.addons_rate > 0 && (
                                      <Typography variant="caption" sx={{ display: 'block', color: '#059669', fontWeight: 700, fontSize: '0.7rem' }}>
                                        +{product.addons_rate} ad-ons
                                      </Typography>
                                    )}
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
                      <TableRow sx={{ bgcolor: BRAND.supporting.periwinkle, borderTop: '2px solid #dee2e6', '& td': { bgcolor: `${BRAND.supporting.periwinkle} !important`, color: 'white !important' } }}>
                        <TableCell colSpan={8} sx={{ py: 1.5, fontWeight: 800, textAlign: 'right', fontSize: '0.95rem' }}>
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
                        <TableCell align="right" sx={{ py: 1.5, fontWeight: 900, fontSize: '1.05rem', color: '#ffffff !important' }}>
                          PKR {Number(calculateTotalAmount()).toFixed(0)}
                        </TableCell>
                        <TableCell colSpan={3} sx={{ py: 1.5 }} />
                      </TableRow>
                    )}
                  </TableBody>
                </Table>
              </TableContainer>

              {/* Notes + quotation summary */}
              <Box
                sx={{
                  display: 'grid',
                  gridTemplateColumns: { xs: '1fr', lg: '1fr minmax(320px, 400px)' },
                  gap: 2,
                  alignItems: 'stretch',
                  mt: 0.5,
                }}
              >
                <Box
                  sx={{
                    p: 2,
                    borderRadius: 2,
                    border: '1px solid #e2e8f0',
                    bgcolor: '#fff',
                    display: 'flex',
                    flexDirection: 'column',
                    minHeight: 220,
                  }}
                >
                  <Typography sx={{ fontSize: '0.6875rem', fontWeight: 800, color: '#64748b', letterSpacing: '0.06em', textTransform: 'uppercase', mb: 1.25 }}>
                    Notes & Reference
                  </Typography>
                  <TextField
                    fullWidth
                    multiline
                    minRows={5}
                    placeholder="Add terms, delivery notes, or customer reference for this quotation..."
                    value={paymentData.notes}
                    onChange={(e) => handlePaymentDataChange('notes', e.target.value)}
                    sx={{
                      flex: 1,
                      '& .MuiOutlinedInput-root': {
                        height: '100%',
                        alignItems: 'flex-start',
                        borderRadius: 1.5,
                        bgcolor: '#f8fafc',
                        fontSize: '0.875rem',
                        '& fieldset': { borderColor: '#e2e8f0' },
                        '&:hover fieldset': { borderColor: '#cbd5e1' },
                        '&.Mui-focused fieldset': { borderColor: BRAND.supporting.periwinkle },
                      },
                    }}
                  />
                  <Typography sx={{ mt: 1.25, fontSize: '0.75rem', color: '#94a3b8' }}>
                    {productTableData.length} item{productTableData.length === 1 ? '' : 's'} in this quotation
                  </Typography>
                </Box>

                <Box
                  sx={{
                    borderRadius: 2.5,
                    overflow: 'hidden',
                    border: '1px solid #c7d2fe',
                    boxShadow: '0 4px 14px rgba(94, 110, 237, 0.12)',
                    display: 'flex',
                    flexDirection: 'column',
                  }}
                >
                  <Box sx={{ px: 2.5, py: 1.75, bgcolor: BRAND.supporting.periwinkle, color: '#fff' }}>
                    <Typography sx={{ fontWeight: 800, fontSize: '0.9375rem', letterSpacing: '0.02em' }}>
                      Quotation Summary
                    </Typography>
                    <Typography sx={{ fontSize: '0.75rem', opacity: 0.9, mt: 0.25 }}>
                      Price estimate — not posted to ledger
                    </Typography>
                  </Box>

                  <Box sx={{ p: 2.5, bgcolor: BRAND.tint.periwinkle, flex: 1, display: 'flex', flexDirection: 'column', gap: 1.5 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.25 }}>
                      <Typography sx={{ fontSize: '0.875rem', color: '#166534', fontWeight: 700 }}>Total Glass Price</Typography>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#166534', fontFamily: 'ui-monospace, monospace' }}>
                        PKR {calculateGlassTotal()}
                      </Typography>
                    </Box>

                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.25 }}>
                      <Typography sx={{ fontSize: '0.875rem', color: '#065f46', fontWeight: 700 }}>Total Ad On&apos;s</Typography>
                      <Typography sx={{ fontWeight: 800, fontSize: '0.95rem', color: '#065f46', fontFamily: 'ui-monospace, monospace' }}>
                        PKR {calculateAddonsTotal()}
                      </Typography>
                    </Box>

                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.25, borderTop: '1px dashed #cbd5e1', pt: 0.75 }}>
                      <Typography sx={{ fontSize: '0.875rem', color: '#0f172a', fontWeight: 800 }}>Net Items Total</Typography>
                      <Typography sx={{ fontWeight: 900, fontSize: '1.05rem', color: '#0f172a', fontFamily: 'ui-monospace, monospace' }}>
                        {fmtAmt(calculateTotalAmount())}
                      </Typography>
                    </Box>

                    {[
                      { label: 'Fitter Amount', field: 'fitterAmount' },
                      { label: 'Hardware Amount', field: 'hardwareAmount' },
                      { label: 'Labour', field: 'labour' },
                      { label: 'Delivery Charges', field: 'deliveryCharges' },
                      { label: 'Discount', field: 'discount' },
                    ].map(({ label, field }) => (
                    <Box key={field} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 2, py: 0.25 }}>
                      <Typography sx={{ fontSize: '0.875rem', color: field === 'discount' ? '#be123c' : '#475569', fontWeight: 600 }}>{label}</Typography>
                      <TextField
                        size="small"
                        type="number"
                        value={paymentData[field] || ''}
                        onChange={(e) => handlePaymentDataChange(field, e.target.value)}
                        onFocus={(e) => e.target.select()}
                        placeholder="0"
                        inputProps={{ min: 0 }}
                        InputProps={{
                          startAdornment: <InputAdornment position="start"><Typography sx={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 700 }}>PKR</Typography></InputAdornment>,
                        }}
                        sx={{
                          width: 160,
                          '& .MuiOutlinedInput-root': {
                            height: 36,
                            bgcolor: '#fff',
                            borderRadius: 1.25,
                            '& fieldset': { borderColor: '#c7d2fe' },
                            '&:hover fieldset': { borderColor: BRAND.supporting.periwinkle },
                            '&.Mui-focused fieldset': { borderColor: BRAND.supporting.periwinkle },
                          },
                          '& .MuiInputBase-input': {
                            fontWeight: 700,
                            textAlign: 'right',
                            fontSize: '0.875rem',
                            py: 0.75,
                          },
                        }}
                      />
                    </Box>
                    ))}

                    {calculateTransportTotal() > 0 && (
                      <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', py: 0.25 }}>
                        <Typography sx={{ fontSize: '0.875rem', color: '#475569', fontWeight: 600 }}>Transport</Typography>
                        <Typography sx={{ fontWeight: 700, fontSize: '0.9375rem', color: '#1e293b', fontFamily: 'ui-monospace, monospace' }}>
                          {fmtAmt(calculateTransportTotal())}
                        </Typography>
                      </Box>
                    )}

                    <Divider sx={{ borderColor: '#c7d2fe', my: 0.5 }} />

                    <Box
                      sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        px: 1.75,
                        py: 1.25,
                        borderRadius: 1.5,
                        bgcolor: '#fff',
                        border: '1px solid #c7d2fe',
                      }}
                    >
                      <Typography sx={{ fontWeight: 800, fontSize: '1rem', color: '#1e293b' }}>Quoted Total</Typography>
                      <Typography sx={{ fontWeight: 900, fontSize: '1.375rem', color: BRAND.text.periwinkle, fontFamily: 'ui-monospace, monospace', lineHeight: 1 }}>
                        {fmtAmt(calculateGrandTotal())}
                      </Typography>
                    </Box>

                    <Button
                      fullWidth
                      variant="contained"
                      size="large"
                      onClick={handleSaveBill}
                      disabled={savingQuotation || productTableData.length === 0}
                      startIcon={savingQuotation ? <CircularProgress size={18} color="inherit" /> : <ReceiptLongIcon />}
                      sx={{
                        mt: 'auto',
                        py: 1.35,
                        bgcolor: BRAND.supporting.periwinkle,
                        fontSize: '1rem',
                        fontWeight: 800,
                        textTransform: 'none',
                        borderRadius: 1.75,
                        boxShadow: '0 4px 12px rgba(94, 110, 237, 0.35)',
                        '&:hover': { bgcolor: '#4a57d4', boxShadow: '0 6px 16px rgba(94, 110, 237, 0.4)' },
                        '&:disabled': { bgcolor: '#c7d2fe', color: '#fff' },
                      }}
                    >
                      {savingQuotation
                        ? (saveStatusMessage || (editSaleId ? 'Updating...' : 'Saving...'))
                        : (editSaleId ? 'Update Quotation' : 'Save Quotation')}
                    </Button>
                  </Box>
                </Box>
              </Box>
            </CardContent>
          </Card>
        </Stack>
      </Container>
    </DashboardLayout>
  );

  // Render List View
  const renderListView = () => (
    <DashboardLayout>
      <Container maxWidth={false} sx={{ py: { xs: 2, md: 2.5 }, px: { xs: 1, sm: 2 } }}>
        <Stack spacing={3}>
          <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-start' }}>
            <Button
              variant="contained"
              startIcon={<AddIcon sx={{ fontSize: 26 }} />}
              onClick={handleNewQuotation}
              size="large"
              sx={{
                background: `linear-gradient(135deg, ${BRAND.supporting.periwinkle} 0%, #4a57d4 100%)`,
                boxShadow: '0 4px 16px rgba(94, 110, 237, 0.32)',
                px: 5,
                py: 1.75,
                fontSize: '1.125rem',
                fontWeight: 700,
                minWidth: 320,
                height: 70,
                borderRadius: 2.5,
                textTransform: 'none',
                letterSpacing: '0.02em',
                color: '#fff',
                transition: 'transform 0.2s ease, box-shadow 0.2s ease',
                '&:hover': {
                  background: 'linear-gradient(135deg, #4a57d4 0%, #3b44b8 100%)',
                  boxShadow: '0 6px 22px rgba(94, 110, 237, 0.42)',
                  transform: 'translateY(-1px)',
                },
              }}
            >
              New Quotation
            </Button>
          </Box>

          <Card sx={QUOTE_PAGE_CARD_SX}>
            <Box sx={{ px: { xs: 1.5, md: 2 }, py: 1.75, bgcolor: '#f8fafc', borderBottom: '1px solid #e2e8f0' }}>
              <Box sx={QUOTE_STATS_GRID}>
                {[
                  { title: 'Total Quotations', val: quotationStats.totalCount, color: BRAND.text.periwinkle, bg: BRAND.tint.periwinkle, icon: <DescriptionIcon fontSize="small" />, isCount: true },
                  { title: 'Quoted Value', val: quotationStats.totalValue, color: BRAND.text.blue, bg: BRAND.tint.blue, icon: <AttachMoneyIcon fontSize="small" /> },
                  { title: 'Total Discount', val: quotationStats.totalDiscount, color: BRAND.text.pink, bg: BRAND.tint.pink, icon: <TrendingDownIcon fontSize="small" /> },
                  { title: 'This Month', val: quotationStats.thisMonth, color: BRAND.text.green, bg: BRAND.tint.green, icon: <ReceiptLongIcon fontSize="small" />, isCount: true },
                ].map((stat, i) => (
                  <Box key={i} sx={{ display: 'flex', alignItems: 'center', gap: 1.25, p: 1.5, borderRadius: 1.5, border: '1px solid #e2e8f0', bgcolor: '#fff' }}>
                    <Box sx={{ width: 38, height: 38, borderRadius: 1.25, bgcolor: stat.bg, color: stat.color, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      {stat.icon}
                    </Box>
                    <Box sx={{ minWidth: 0, flex: 1 }}>
                      <Typography noWrap sx={{ fontSize: '0.625rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                        {stat.title}
                      </Typography>
                      <Typography noWrap sx={{ fontWeight: 800, color: stat.color, fontSize: '0.9375rem', mt: 0.25 }}>
                        {!stat.isCount && <Box component="span" sx={{ fontSize: '0.625rem', mr: 0.35, opacity: 0.85, fontWeight: 700 }}>PKR</Box>}
                        {stat.isCount ? stat.val : fmtAmt(stat.val)}
                      </Typography>
                    </Box>
                  </Box>
                ))}
              </Box>
            </Box>

            <Box sx={{ px: { xs: 1.5, md: 2 }, py: 1.5, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, borderBottom: '1px solid #e2e8f0' }}>
              <Typography sx={{ fontWeight: 700, color: '#1e293b', fontSize: '0.9375rem', display: 'flex', alignItems: 'center', gap: 1 }}>
                <FilterIcon sx={{ color: BRAND.supporting.periwinkle, fontSize: 20 }} />
                Filters & Sorting
              </Typography>
              <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1.25 }}>
                <Chip
                  size="small"
                  label={`${sortedQuotations.length} / ${sales.filter((s) => s.bill_type === 'QUOTATION').length}`}
                  sx={{ bgcolor: BRAND.tint.periwinkle, color: BRAND.text.periwinkle, fontWeight: 700, height: 32, borderRadius: '8px' }}
                />
                <Button
                  onClick={clearFilters}
                  size="small"
                  variant="outlined"
                  startIcon={<ClearIcon sx={{ fontSize: 18 }} />}
                  sx={{ textTransform: 'none', fontWeight: 600, color: '#64748b', borderColor: '#cbd5e1', borderRadius: '8px', height: 32 }}
                >
                  Clear All
                </Button>
              </Box>
            </Box>

            <Box sx={{ px: { xs: 1.5, md: 2 }, py: 2, borderBottom: '1px solid #e2e8f0', bgcolor: '#fafbfc' }}>
              <Box sx={QUOTE_FILTER_GRID}>
                <Box sx={{ gridColumn: { xs: '1', md: 'span 2' } }}>
                  <TextField
                    fullWidth
                    size="small"
                    label="Search Quotations"
                    placeholder="ID, Customer, Reference, or Amount..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    InputProps={{ startAdornment: <InputAdornment position="start"><SearchIcon sx={{ color: '#94a3b8', fontSize: 20 }} /></InputAdornment> }}
                    sx={QUOTE_FILTER_FIELD_SX}
                  />
                </Box>
                <Box>
                  <Autocomplete
                    fullWidth
                    size="small"
                    options={customers}
                    getOptionLabel={(option) => option.cus_name || ''}
                    filterOptions={filterCustomerDropdown}
                    value={customers.find((c) => c.cus_id?.toString() === filterCustomer) || null}
                    onChange={(event, newValue) => setFilterCustomer(newValue ? newValue.cus_id.toString() : '')}
                    renderInput={(params) => <TextField {...params} label="Customer" placeholder="All Customers" sx={QUOTE_FILTER_FIELD_SX} />}
                  />
                </Box>
                <Box>
                  <DateFilterInput fullWidth size="small" label="From Date" value={dateFrom} onChange={(val) => setDateFrom(val)} sx={QUOTE_FILTER_FIELD_SX} />
                </Box>
                <Box>
                  <DateFilterInput fullWidth size="small" label="To Date" value={dateTo} onChange={(val) => setDateTo(val)} sx={QUOTE_FILTER_FIELD_SX} />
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
                    renderInput={(params) => <TextField {...params} label="Sort By" sx={QUOTE_FILTER_FIELD_SX} />}
                  />
                </Box>
              </Box>
            </Box>

            <Box sx={{ px: { xs: 1.5, md: 2 }, py: 1.25, display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderBottom: '1px solid #cbd5e1', bgcolor: '#f1f5f9' }}>
              <Typography sx={{ fontWeight: 700, color: '#1e293b', fontSize: '0.875rem' }}>Quotations List</Typography>
              <Typography sx={{ fontSize: '0.8125rem', color: '#64748b', fontWeight: 600 }}>
                Showing {sortedQuotations.length} quotation{sortedQuotations.length === 1 ? '' : 's'}
              </Typography>
            </Box>

            <TableContainer sx={{ overflowX: 'auto', maxHeight: 'calc(100vh - 340px)' }}>
              <Table stickyHeader sx={QUOTE_EXCEL_TABLE_SX}>
                <TableHead>
                  <TableRow>
                    {[
                      { label: 'Quote #', align: 'left' },
                      { label: 'Customer', align: 'left' },
                      { label: 'Items', align: 'left' },
                      { label: 'Reference', align: 'left' },
                      { label: 'Total', align: 'right' },
                      { label: 'Discount', align: 'right' },
                      { label: 'Date', align: 'center' },
                      { label: 'Actions', align: 'center' },
                    ].map((col) => (
                      <TableCell key={col.label} align={col.align} sx={QUOTE_EXCEL_HEAD_SX}>{col.label}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sortedQuotations.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={8} align="center" sx={{ py: 6 }}>
                        <DescriptionIcon sx={{ fontSize: 48, color: '#cbd5e1', mb: 1 }} />
                        <Typography sx={{ fontWeight: 600, color: '#64748b' }}>
                          {sales.filter((s) => s.bill_type === 'QUOTATION').length === 0 ? 'No quotations yet' : 'No quotations match your filters'}
                        </Typography>
                        <Typography sx={{ fontSize: '0.8125rem', color: '#94a3b8', mt: 0.5 }}>
                          Create a quotation to share prices with customers before billing.
                        </Typography>
                      </TableCell>
                    </TableRow>
                  ) : (
                    sortedQuotations.map((sale, rowIndex) => (
                      <TableRow
                        key={sale.sale_id}
                        onClick={() => handleOpenCustomerLedger(sale)}
                        sx={{
                          bgcolor: rowIndex % 2 === 0 ? '#ffffff' : '#f8fafc',
                          '&:hover': { bgcolor: BRAND.tint.periwinkle },
                          cursor: 'pointer',
                        }}
                      >
                        <TableCell sx={{ fontWeight: 700, color: BRAND.text.periwinkle, whiteSpace: 'nowrap' }}>
                          #{sale.sale_id}
                        </TableCell>
                        <TableCell sx={{ fontWeight: 600, maxWidth: 160, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sale.customer?.cus_name || 'N/A'}
                        </TableCell>
                        <TableCell sx={{ minWidth: 180, maxWidth: 280 }}>{renderQuotationLineItemsCell(sale)}</TableCell>
                        <TableCell sx={{ color: '#64748b', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {sale.reference || '—'}
                        </TableCell>
                        <TableCell sx={{ ...QUOTE_NUM_CELL_SX, fontWeight: 700, color: '#1e293b' }}>{fmtAmt(sale.total_amount)}</TableCell>
                        <TableCell sx={QUOTE_NUM_CELL_SX}>{fmtAmt(sale.discount)}</TableCell>
                        <TableCell align="center" sx={{ color: '#64748b', whiteSpace: 'nowrap' }}>
                          {formatDatePK(sale.created_at) || '—'}
                        </TableCell>
                        <TableCell align="center" sx={{ p: 0.4, whiteSpace: 'nowrap' }} onClick={(e) => e.stopPropagation()}>
                          <Stack direction="row" spacing={0} justifyContent="center">
                            <Tooltip title="Convert to Sale">
                              <IconButton size="small" sx={{ color: BRAND.text.green, p: 0.4 }} onClick={() => router.push(`/dashboard/sales?view=create&quotationId=${sale.sale_id}`)}>
                                <ReceiptLongIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Convert to Order">
                              <IconButton size="small" sx={{ color: '#0284c7', p: 0.4 }} onClick={() => router.push(`/dashboard/orders?view=create&quotationId=${sale.sale_id}`)}>
                                <ShoppingCartIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="View / Print">
                              <IconButton size="small" color="primary" sx={{ p: 0.4 }} onClick={() => handleViewReceipt(sale)}>
                                <ReceiptIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Send via WhatsApp (Green-API)">
                              <IconButton size="small" sx={{ color: '#25D366', p: 0.4 }} onClick={() => handleSendWhatsAppFromList(sale)} disabled={isSendingWhatsApp}>
                                <WhatsAppIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Print A5">
                              <IconButton size="small" sx={{ color: '#64748b', p: 0.4 }} onClick={() => handlePrintFromList(sale, 'A4')}>
                                <PrintIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Edit">
                              <IconButton size="small" sx={{ color: '#f59e0b', p: 0.4 }} onClick={() => handleEdit(sale)}>
                                <EditIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                            <Tooltip title="Delete">
                              <IconButton size="small" sx={{ color: BRAND.primary.pink, p: 0.4 }} onClick={() => handleDelete(sale.sale_id)}>
                                <DeleteIcon sx={{ fontSize: 17 }} />
                              </IconButton>
                            </Tooltip>
                          </Stack>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </TableContainer>
          </Card>
        </Stack>
      </Container>
    </DashboardLayout>
  );

  return (
    <>
      <Suspense fallback={<CircularProgress />}>
        {currentView === 'create' ? renderCreateView() : renderListView()}
      </Suspense>

      {/* Customer Creation Popup */}
      <Dialog
        open={customerPopupOpen}
        onClose={handleCloseCustomerPopup}
        maxWidth="md"
        fullWidth
        PaperProps={{
          sx: {
            borderRadius: 3,
            overflow: 'hidden'
          }
        }}
      >
        <DialogTitle sx={{
          bgcolor: BRAND.supporting.periwinkle,
          color: '#fff',
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          py: 2
        }}>
          <Typography variant="h6" sx={{ fontWeight: 800 }}>Add New Customer Account</Typography>
          <IconButton onClick={handleCloseCustomerPopup} size="small" sx={{ color: '#fff' }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 3, bgcolor: '#f8fafc' }}>
          <Grid container spacing={2} sx={{ mt: 0.5 }}>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                required
                label="Account Name"
                value={newCustomer.cus_name}
                onChange={(e) => setNewCustomer({ ...newCustomer, cus_name: e.target.value })}
                placeholder="Enter customer name"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                required
                label="Phone Number"
                value={newCustomer.cus_phone_no}
                onChange={(e) => setNewCustomer({ ...newCustomer, cus_phone_no: e.target.value })}
                placeholder="0300-1234567"
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Secondary Phone (Optional)"
                value={newCustomer.cus_phone_no2 || ''}
                onChange={(e) => setNewCustomer({ ...newCustomer, cus_phone_no2: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Address"
                value={newCustomer.cus_address || ''}
                onChange={(e) => setNewCustomer({ ...newCustomer, cus_address: e.target.value })}
                placeholder="City or Street Address"
              />
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth size="small">
                <InputLabel>Category</InputLabel>
                <Select
                  value={newCustomer.cus_category || (customerCategories[0]?.cus_cat_id || '')}
                  label="Category"
                  onChange={(e) => setNewCustomer({ ...newCustomer, cus_category: e.target.value })}
                >
                  {customerCategories.map(cat => (
                    <MenuItem key={cat.cus_cat_id} value={cat.cus_cat_id}>{cat.cus_cat_title}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth size="small">
                <InputLabel>Customer Type</InputLabel>
                <Select
                  value={newCustomer.cus_type || (customerTypes[0]?.cus_type_id || '')}
                  label="Customer Type"
                  onChange={(e) => setNewCustomer({ ...newCustomer, cus_type: e.target.value })}
                >
                  {customerTypes.map(t => (
                    <MenuItem key={t.cus_type_id} value={t.cus_type_id}>{t.cus_type_title}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={4}>
              <FormControl fullWidth size="small">
                <InputLabel>City</InputLabel>
                <Select
                  value={newCustomer.city_id || (cities[0]?.city_id || '')}
                  label="City"
                  onChange={(e) => setNewCustomer({ ...newCustomer, city_id: e.target.value })}
                >
                  {cities.map(c => (
                    <MenuItem key={c.city_id} value={c.city_id}>{c.city_name}</MenuItem>
                  ))}
                </Select>
              </FormControl>
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                label="Reference / Notes"
                value={newCustomer.cus_reference || ''}
                onChange={(e) => setNewCustomer({ ...newCustomer, cus_reference: e.target.value })}
              />
            </Grid>
            <Grid item xs={12} md={6}>
              <TextField
                fullWidth
                type="number"
                label="Opening Balance (PKR)"
                value={newCustomer.cus_balance || 0}
                onChange={(e) => setNewCustomer({ ...newCustomer, cus_balance: e.target.value })}
              />
            </Grid>
          </Grid>
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#f1f5f9', borderTop: '1px solid #e2e8f0' }}>
          <Button onClick={handleCloseCustomerPopup} sx={{ color: '#64748b' }}>Cancel</Button>
          <Button onClick={handleCreateCustomer} variant="contained" sx={{ bgcolor: BRAND.supporting.periwinkle, '&:hover': { bgcolor: '#4a57d4' } }}>
            Create Customer
          </Button>
        </DialogActions>
      </Dialog>

      {/* Receipt Dialog */}
      <Dialog
        open={receiptDialogOpen}
        onClose={() => setReceiptDialogOpen(false)}
        maxWidth="md"
        fullWidth
        className="no-print"
        PaperProps={{ sx: { borderRadius: 3, overflow: 'hidden' } }}
      >
        <DialogTitle sx={{
          bgcolor: BRAND.primary.green,
          color: '#fff',
          fontWeight: 800,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          py: 2,
        }}>
          <Box>
            <Typography variant="h6" sx={{ fontWeight: 800 }}>Quotation Preview</Typography>
            <Typography variant="caption" sx={{ opacity: 0.9 }}>
              {currentBillData ? `#${currentBillData.sale_id}` : ''} · Valid price estimate
            </Typography>
          </Box>
          <IconButton onClick={() => setReceiptDialogOpen(false)} size="small" sx={{ color: '#fff' }}>
            <CloseIcon />
          </IconButton>
        </DialogTitle>
        <DialogContent sx={{ p: 0, bgcolor: 'white' }}>
          <Box sx={{ p: 1.5, pb: 1, display: 'flex', gap: 1, borderBottom: '1px solid #e2e8f0', bgcolor: '#f8fafc', flexWrap: 'wrap' }} className="no-print">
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

          {currentBillData && (
            <Box id="receipt-preview" className="thermal-receipt" sx={{ width: '100%', bgcolor: 'white', p: { xs: 1, sm: 2 }, color: '#000' }}>
              <CommercialInvoiceReceipt bill={currentBillData} copyType={activeReceiptCopy} isQuotation={true} />
            </Box>
          )}
        </DialogContent>
        <DialogActions sx={{ px: 3, py: 2, bgcolor: '#f8fafc', borderTop: '1px solid #e2e8f0', flexWrap: 'wrap', gap: 1 }} className="no-print">
          <Button onClick={() => setReceiptDialogOpen(false)} sx={{ color: '#64748b' }}>Close</Button>
          {currentBillData?.sale_id && (
            <>
              <Button
                onClick={() => {
                  setReceiptDialogOpen(false);
                  router.push(`/dashboard/sales?view=create&quotationId=${currentBillData.sale_id}`);
                }}
                startIcon={<ReceiptLongIcon />}
                variant="contained"
                sx={{ bgcolor: BRAND.primary.green, '&:hover': { bgcolor: '#047857' } }}
              >
                Convert to Sale
              </Button>
              <Button
                onClick={() => {
                  setReceiptDialogOpen(false);
                  router.push(`/dashboard/orders?view=create&quotationId=${currentBillData.sale_id}`);
                }}
                startIcon={<ShoppingCartIcon />}
                variant="contained"
                sx={{ bgcolor: '#0284c7', '&:hover': { bgcolor: '#0369a1' } }}
              >
                Convert to Order
              </Button>
            </>
          )}
          <Button
            variant="contained"
            sx={{
              minWidth: 140,
              bgcolor: '#25D366',
              '&:hover': { bgcolor: '#1ebe5d' },
              color: 'white',
              fontWeight: 600
            }}
            onClick={() => handleSendWhatsApp(currentBillData, 'receipt-preview')}
            disabled={isSendingWhatsApp}
            title={!currentBillData?.customer?.cus_phone_no ? 'Click to enter phone & send quotation via WhatsApp' : 'Send quotation via Green-API WhatsApp'}
            startIcon={isSendingWhatsApp ? <CircularProgress size={16} sx={{ color: 'white' }} /> : <WhatsAppIcon />}
          >
            {isSendingWhatsApp ? 'Sending...' : 'WhatsApp'}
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
            onClick={() => handlePrintCopy('OFFICE', currentBillData)}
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
            onClick={() => handlePrintCopy('CUSTOMER', currentBillData)}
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
            onClick={() => handlePrintCopy('CUTTER', currentBillData)}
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
                  fileName: `Quotation-${currentBillData?.sale_id || 'quote'}-${activeReceiptCopy}.pdf`,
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
              background: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
              color: '#fff',
              fontWeight: 700,
              boxShadow: '0 4px 12px rgba(14,165,233,0.35)',
              '&:hover': {
                background: 'linear-gradient(135deg, #0284c7 0%, #1d4ed8 100%)',
              }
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

      {/* Reusable Product Form Modal */}
      <ProductFormModal
        open={showAddProductModal}
        onClose={() => setShowAddProductModal(false)}
        categories={productCategories}
        subcategories={productSubcategories}
        stores={stores}
        formulas={formulas}
        onSuccess={(newProduct) => {
          if (newProduct) {
            setProducts(prev => [newProduct, ...prev]);
            setFormSelectedProduct(newProduct);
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

      {/* Snackbar */}
      <Snackbar
        open={snackbar.open}
        autoHideDuration={6000}
        onClose={handleSnackbarClose}
      >
        <Alert onClose={handleSnackbarClose} severity={snackbar.severity}>
          {snackbar.message}
        </Alert>
      </Snackbar>

      {/* Off-screen print templates — never shown on screen, only in print dialog */}
      <QuotationPrintTemplates billData={currentBillData || selectedBill} />

      <style jsx global>{`
        @media print {
          body.print-thermal *,
          body.print-a4 * {
            visibility: hidden !important;
          }

          body.print-thermal .dashboard-layout-root,
          body.print-thermal .MuiContainer-root,
          body.print-thermal .MuiDialog-root,
          body.print-thermal .MuiDialog-container,
          body.print-thermal .no-print,
          body.print-a4 .dashboard-layout-root,
          body.print-a4 .MuiDialog-root,
          body.print-a4 .MuiDialog-container,
          body.print-a4 .no-print {
            display: none !important;
            height: 0 !important;
            overflow: hidden !important;
          }

          body.print-thermal #printable-invoice-thermal,
          body.print-thermal #printable-invoice-thermal * {
            visibility: visible !important;
          }

          body.print-thermal #printable-invoice-thermal {
            display: block !important;
            position: fixed !important;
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

          body.print-a4 #printable-invoice-a4,
          body.print-a4 #printable-invoice-a4 * {
            visibility: visible !important;
          }

          body.print-a4 #printable-invoice-a4 {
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
          }
        }
      `}</style>

    </>
  );
}

export default function QuotationsPage() {
  return (
    <Suspense fallback={<CircularProgress />}>
      <QuotationsPageContent />
    </Suspense>
  );
}
