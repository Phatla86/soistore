import type { Order, ShopInfo } from '../types';
import { A6PackingSlipModal } from '../features/print/A6PackingSlipModal';

interface BatchPrintModalProps {
  open: boolean;
  onClose: () => void;
  orders: Order[];
  shopInfo: ShopInfo;
}

export function BatchPrintModal({ open, onClose, orders, shopInfo }: BatchPrintModalProps) {
  if (!open || orders.length === 0) return null;
  return <A6PackingSlipModal orders={orders} shopInfo={shopInfo} onClose={onClose} />;
}
