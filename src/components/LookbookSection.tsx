import { useMemo, useState } from 'react';
import { ArrowUpRight, ChevronDown, Layers, MapPin, Paintbrush, Plus, ShoppingBag } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { useCurrency } from '../contexts/CurrencyContext';
import { useI18n } from '../contexts/LanguageContext';
import { formatColorLabel, localizeComboLabel } from '../utils/commerce';
import {
  LOOKBOOK_SETS,
  calculateLookbookSetPricing,
  resolveLookbookItems,
  type LookbookImageKey,
} from '../utils/lookbook';
import type { SizeOption } from '../types';
import { useScrollReveal } from '../hooks/useScrollReveal';
import { clampStaggerIndex } from '../utils/motionMath';
import { MobileSheet } from './MobileSheet';
import { ProductImage } from './ProductImage';

import urbanMinimalImg from '../assets/images/hero_tshirt_campaign_1797908455941.jpg';
import officeSmartImg from '../assets/images/tee_cobalt_pocket_1797908458336.jpg';
import weekendRelaxImg from '../assets/images/tee_women_baby_1797908458427.jpg';

const LOOKBOOK_IMAGES: Record<LookbookImageKey, string> = {
  urban_minimal: urbanMinimalImg,
  office_smart: officeSmartImg,
  weekend_relax: weekendRelaxImg,
};

interface LookbookSectionProps {
  onOpenProduct: (productId: string) => void;
  onOpenBundleBuilder: () => void;
  onOpenPrintStudio: () => void;
}

export function LookbookSection({
  onOpenProduct,
  onOpenBundleBuilder,
  onOpenPrintStudio,
}: LookbookSectionProps) {
  const { language } = useI18n();
  const { formatPrice } = useCurrency();
  const isEn = language === 'en';
  const { products, shopInfo, addToCart, notify } = useApp();
  const [isOpen, setIsOpen] = useState(false);
  const [mobileSheetOpen, setMobileSheetOpen] = useState(false);
  const [mobileLookIdx, setMobileLookIdx] = useState(0);
  const [selectedHotspotByLook, setSelectedHotspotByLook] = useState<Record<string, string>>({});
  const [variantSelections, setVariantSelections] = useState<
    Record<string, { color: string; size: SizeOption }>
  >({});
  const [addingLookId, setAddingLookId] = useState<string | null>(null);
  const reveal = useScrollReveal<HTMLElement>();

  const resolvedLooks = useMemo(() => {
    const safeProducts = Array.isArray(products) ? products : [];
    return LOOKBOOK_SETS.map((look) => ({
      look,
      items: resolveLookbookItems(look, safeProducts),
    })).filter((entry) => entry.items.length > 0);
  }, [products]);

  const lookbookProducts = useMemo(() => {
    const map = new Map<string, (typeof resolvedLooks)[number]['items'][number]['product']>();
    for (const entry of resolvedLooks) {
      for (const item of entry.items) {
        if (item?.product?.id && !map.has(item.product.id)) {
          map.set(item.product.id, item.product);
        }
      }
    }
    return Array.from(map.values()).slice(0, 4);
  }, [resolvedLooks]);

  if (resolvedLooks.length === 0) return null;

  const getItemSelection = (lookId: string, hotspotId: string, fallbackColor: string, fallbackSize: SizeOption) => {
    const key = `${lookId}:${hotspotId}`;
    return variantSelections[key] || { color: fallbackColor, size: fallbackSize };
  };

  const setItemSelection = (lookId: string, hotspotId: string, patch: { color?: string; size?: SizeOption }, fallbackColor: string, fallbackSize: SizeOption) => {
    const key = `${lookId}:${hotspotId}`;
    setVariantSelections((prev) => {
      const current = prev[key] || { color: fallbackColor, size: fallbackSize };
      return {
        ...prev,
        [key]: {
          color: patch.color ?? current.color,
          size: patch.size ?? current.size,
        },
      };
    });
  };

  const handleAddFullSet = async (lookId: string) => {
    const entry = resolvedLooks.find((r) => r.look.id === lookId);
    if (!entry || addingLookId) return;
    setAddingLookId(lookId);
    try {
      for (const item of entry.items) {
        const chosen = getItemSelection(lookId, item.hotspot.id, item.color, item.size);
        await addToCart(item.product, chosen.size, chosen.color, 1);
      }
      notify(
        isEn
          ? `Added full "${entry.look.title}" set (${entry.items.length} tees) to bag.`
          : `Đã thêm trọn set "${entry.look.title}" (${entry.items.length} áo) vào giỏ hàng.`,
        'success',
      );
    } catch {
      notify(
        isEn
          ? 'Could not add the full set to bag. Please try again.'
          : 'Không thể thêm trọn set vào giỏ hàng. Vui lòng thử lại.',
        'error',
      );
    } finally {
      setAddingLookId(null);
    }
  };

  const activeMobileEntry = resolvedLooks[mobileLookIdx] || resolvedLooks[0];

  const renderLookCard = (entry: (typeof resolvedLooks)[number], idx = 0, staggered = false) => {
    const { look, items } = entry;
    const activeHotspotId = selectedHotspotByLook[look.id] || items[0].hotspot.id;
    const activeItem = items.find((it) => it.hotspot.id === activeHotspotId) || items[0];
    const chosen = getItemSelection(
      look.id,
      activeItem.hotspot.id,
      activeItem.color,
      activeItem.size,
    );
    const setPricing = calculateLookbookSetPricing(items, shopInfo);
    const localizedSetLabel = localizeComboLabel(setPricing.label, language);

    return (
      <article
        key={look.id}
        style={
          staggered
            ? ({ '--soi-stagger-index': clampStaggerIndex(idx, 6) } as React.CSSProperties)
            : undefined
        }
        className={`${staggered ? 'soi-stagger-item ' : ''}flex flex-col overflow-hidden rounded-xl border border-black/8 bg-white transition-shadow duration-300 hover:shadow-md dark:border-[#27272A] dark:bg-[#111113]`}
      >
        {/* Lookbook Photo + Interactive Hotspot Pins (4:5 Editorial Portrait) */}
        <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#F2F0EC] dark:bg-[#18181B]">
          <img
            src={LOOKBOOK_IMAGES[look.imageKey]}
            alt={`${look.title} — ${isEn ? look.subtitleEn : look.subtitle}`}
            loading="lazy"
            decoding="async"
            onError={(e) => {
              const fallback = LOOKBOOK_IMAGES.urban_minimal;
              if (e.currentTarget.currentSrc !== fallback && e.currentTarget.src !== fallback) {
                e.currentTarget.src = fallback;
              }
            }}
            className="h-full w-full object-cover object-center transition-transform duration-500 hover:scale-[1.02]"
          />
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
            aria-hidden="true"
          />

          {items.map((item, idx) => {
            const isActive = item.hotspot.id === activeItem.hotspot.id;
            return (
              <button
                key={item.hotspot.id}
                type="button"
                onClick={() =>
                  setSelectedHotspotByLook((prev) => ({
                    ...prev,
                    [look.id]: item.hotspot.id,
                  }))
                }
                style={{ left: `${item.hotspot.xPct}%`, top: `${item.hotspot.yPct}%` }}
                aria-label={
                  isEn
                    ? `Select piece ${idx + 1}: ${item.product.name}`
                    : `Chọn điểm phối đồ ${idx + 1}: ${item.product.name}`
                }
                aria-pressed={isActive}
                className={`absolute inline-flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 shadow-md transition-transform focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${
                  isActive
                    ? 'scale-110 border-white bg-[#1D4ED8] text-white'
                    : 'border-[#141413]/20 bg-white/95 text-[#141413] hover:scale-105'
                }`}
              >
                <span className="font-mono text-xs font-bold">{idx + 1}</span>
              </button>
            );
          })}

          <div className="pointer-events-none absolute inset-x-4 bottom-3 flex items-end justify-between gap-2 text-white">
            <div className="min-w-0">
              <p className="text-[11px] font-medium text-white/80">
                {isEn ? look.occasionEn : look.occasion}
              </p>
              <h3 className="truncate font-display text-lg font-extrabold leading-tight">
                {look.title}
              </h3>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded bg-black/55 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-xs">
              <MapPin className="h-3 w-3" aria-hidden="true" />
              {isEn ? `${items.length} pcs` : `${items.length} món`}
            </span>
          </div>
        </div>

        {/* Hotspot Tab Switcher */}
        <div className="grid grid-cols-2 gap-1.5 border-b border-[#E3DDD2] bg-[#FAF8F4] p-2.5 dark:border-[#27272A] dark:bg-[#18181B]">
          {items.map((item, idx) => {
            const isActive = item.hotspot.id === activeItem.hotspot.id;
            return (
              <button
                key={item.hotspot.id}
                type="button"
                onClick={() =>
                  setSelectedHotspotByLook((prev) => ({
                    ...prev,
                    [look.id]: item.hotspot.id,
                  }))
                }
                className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-xs font-semibold transition-colors ${
                  isActive
                    ? 'border-[#141413] bg-[#141413] text-white dark:border-[#FAFAFA] dark:bg-[#FAFAFA] dark:text-[#09090B]'
                    : 'border-[#E4E4E0] bg-white text-[#141413] hover:border-[#141413] dark:border-[#27272A] dark:bg-[#111113] dark:text-[#FAFAFA] dark:hover:border-[#52525B]'
                }`}
              >
                <span className="font-mono text-[11px] opacity-80">{idx + 1}.</span>
                <span className="truncate">
                  {isEn ? item.hotspot.labelEn : item.hotspot.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Active Garment Detail + Quick Selectors */}
        <div key={activeItem.hotspot.id} className="soi-drop-in flex flex-1 flex-col justify-between p-4">
          <div>
            <div className="flex items-start gap-3">
              <button
                type="button"
                onClick={() => {
                  setMobileSheetOpen(false);
                  onOpenProduct(activeItem.product.id);
                }}
                aria-label={isEn ? `View ${activeItem.product.name}` : `Xem chi tiết ${activeItem.product.name}`}
                className="h-16 w-16 shrink-0 overflow-hidden rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] dark:border-[#27272A] dark:bg-[#18181B]"
              >
                <ProductImage
                  src={activeItem.product.imageUrl}
                  alt={activeItem.product.name}
                  className="h-full w-full"
                />
              </button>
              <div className="min-w-0 flex-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileSheetOpen(false);
                    onOpenProduct(activeItem.product.id);
                  }}
                  className="group inline-flex max-w-full items-center gap-1 text-left font-display text-sm font-bold text-[#141413] hover:text-[#1D4ED8] dark:text-[#FAFAFA] dark:hover:text-blue-400"
                >
                  <span className="truncate">{activeItem.product.name}</span>
                  <ArrowUpRight className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:opacity-100" />
                </button>
                <div className="mt-0.5 flex flex-wrap items-center gap-1.5">
                  <p className="font-mono text-sm font-bold text-[#1D4ED8] tabular-nums dark:text-blue-400">
                    {formatPrice(activeItem.product.price)}
                  </p>
                  <span className="rounded-md border border-[#E3DDD2] bg-[#FAF8F4] px-1.5 py-0.5 text-[10px] font-semibold text-[#52525B] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#A1A1AA]">
                    {isEn ? 'Suggested:' : 'Gợi ý:'}{' '}
                    {formatColorLabel(activeItem.hotspot.defaultColorHint, language)} · {activeItem.hotspot.defaultSize}
                  </span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-[#52525B] dark:text-[#A1A1AA]">
                  {isEn ? activeItem.hotspot.stylingNoteEn : activeItem.hotspot.stylingNote}
                </p>
              </div>
            </div>

            {/* Color & Size pickers */}
            <div className="mt-3.5 grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  {isEn ? 'Color' : 'Màu sắc'}
                </label>
                <select
                  value={chosen.color}
                  onChange={(e) =>
                    setItemSelection(
                      look.id,
                      activeItem.hotspot.id,
                      { color: e.target.value },
                      activeItem.color,
                      activeItem.size,
                    )
                  }
                  aria-label={isEn ? `Select color for ${activeItem.product.name}` : `Chọn màu cho ${activeItem.product.name}`}
                  className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-2 text-xs font-medium text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  {activeItem.product.colors.length > 0 ? (
                    activeItem.product.colors.map((c) => (
                      <option key={c.name} value={c.name}>
                        {formatColorLabel(c.name, language)}
                      </option>
                    ))
                  ) : (
                    <option value={chosen.color}>{formatColorLabel(chosen.color, language)}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  {isEn ? 'Size' : 'Kích cỡ'}
                </label>
                <select
                  value={chosen.size}
                  onChange={(e) =>
                    setItemSelection(
                      look.id,
                      activeItem.hotspot.id,
                      { size: e.target.value as SizeOption },
                      activeItem.color,
                      activeItem.size,
                    )
                  }
                  aria-label={isEn ? `Select size for ${activeItem.product.name}` : `Chọn size cho ${activeItem.product.name}`}
                  className="mt-1 h-9 w-full rounded-lg border border-[#E4E4E0] bg-[#F7F7F5] px-2 text-xs font-medium text-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA]"
                >
                  {activeItem.product.sizes.map((sz) => (
                    <option key={sz} value={sz}>
                      Size {sz}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>

          {/* Add Single vs Add Full Set */}
          <div className="mt-4 space-y-2.5 border-t border-[#E4E4E0] pt-3.5 dark:border-[#27272A]">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[#52525B] dark:text-[#A1A1AA]">
                  {isEn
                    ? `Full ${items.length}-Tee Set${localizedSetLabel ? ` · ${localizedSetLabel}` : ''}`
                    : `Trọn set ${items.length} áo${localizedSetLabel ? ` · ${localizedSetLabel}` : ''}`}
                </p>
                <div className="flex items-baseline gap-2">
                  <span className="font-mono text-base font-extrabold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                    {formatPrice(setPricing.finalTotal)}
                  </span>
                  {setPricing.discount > 0 && (
                    <span className="font-mono text-xs text-[#52525B] line-through tabular-nums dark:text-[#A1A1AA]">
                      {formatPrice(setPricing.rawTotal)}
                    </span>
                  )}
                </div>
              </div>
              {setPricing.discount > 0 && (
                <span className="inline-flex shrink-0 items-center rounded-md bg-[#EFF6FF] px-2 py-1 font-mono text-[11px] font-bold text-[#1D4ED8] tabular-nums dark:bg-blue-950/60 dark:text-blue-300">
                  -{formatPrice(setPricing.discount)}
                </span>
              )}
            </div>

            <div className="grid grid-cols-5 gap-2">
              <button
                type="button"
                onClick={() =>
                  addToCart(activeItem.product, chosen.size, chosen.color, 1)
                }
                className="col-span-2 inline-flex h-10 items-center justify-center whitespace-nowrap rounded-lg border border-[#E4E4E0] bg-white px-2.5 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#FAFAFA]"
              >
                {isEn ? 'Add 1 Tee' : 'Thêm lẻ 1 áo'}
              </button>
              <button
                type="button"
                disabled={addingLookId === look.id}
                onClick={() => void handleAddFullSet(look.id)}
                className="col-span-3 inline-flex h-10 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#141413] px-3 text-xs font-bold text-white transition-all duration-150 hover:bg-[#1D4ED8] active:scale-[0.97] disabled:opacity-50 dark:bg-[#FAFAFA] dark:text-[#09090B] dark:hover:bg-[#E4E4E7]"
              >
                <ShoppingBag className="h-3.5 w-3.5" aria-hidden="true" />
                {addingLookId === look.id
                  ? isEn
                    ? 'Adding...'
                    : 'Đang thêm...'
                  : isEn
                    ? 'Add Full Set'
                    : 'Thêm cả set'}
              </button>
            </div>
          </div>
        </div>
      </article>
    );
  };

  return (
    <section
      id="lookbook-section"
      ref={reveal.ref}
      data-visible={reveal.visible ? 'true' : 'false'}
      aria-labelledby="lookbook-heading"
      className="soi-reveal mx-auto max-w-[1680px] border-t border-[#E4E4E0] px-4 py-5 sm:px-6 md:py-8 lg:px-10 xl:px-12 2xl:px-16 dark:border-[#27272A]"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => {
              if (window.innerWidth < 768) {
                setMobileSheetOpen(true);
              } else {
                setIsOpen((v) => !v);
              }
            }}
            aria-expanded={isOpen}
            aria-controls="lookbook-dropdown-panel"
            className="group flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <div className="flex shrink-0 items-center -space-x-2" aria-hidden="true">
              {resolvedLooks.slice(0, 3).map(({ look }) => (
                <img
                  key={look.id}
                  src={LOOKBOOK_IMAGES[look.imageKey]}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  onError={(e) => {
                    const fallback = LOOKBOOK_IMAGES.urban_minimal;
                    if (e.currentTarget.currentSrc !== fallback && e.currentTarget.src !== fallback) {
                      e.currentTarget.src = fallback;
                    }
                  }}
                  className="h-9 w-9 rounded-lg border-2 border-white object-cover shadow-xs transition-transform duration-300 group-hover:scale-105 sm:h-11 sm:w-11 dark:border-[#27272A]"
                />
              ))}
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[#1D4ED8] dark:text-blue-400">
                {isEn
                  ? `Lookbook · ${resolvedLooks.length} sets · ${shopInfo.combo2DiscountPct}%–${shopInfo.combo3DiscountPct}% Combo`
                  : `Lookbook · ${resolvedLooks.length} set · Combo ${shopInfo.combo2DiscountPct}%–${shopInfo.combo3DiscountPct}%`}
              </p>
              <h2
                id="lookbook-heading"
                className="mt-0.5 truncate font-display text-base font-extrabold tracking-tight text-[#141413] sm:text-2xl dark:text-[#FAFAFA]"
              >
                {isEn ? 'Complete Outfit Sets' : 'Gợi ý phối đồ theo set'}
              </h2>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setMobileSheetOpen(true)}
            aria-label={isEn ? 'Open Lookbook' : 'Mở popup Lookbook phối đồ'}
            className="inline-flex h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg border border-[#1D4ED8]/30 bg-[#EFF6FF] px-3 text-xs font-semibold text-[#1D4ED8] md:hidden dark:border-blue-500/40 dark:bg-blue-950/60 dark:text-blue-300"
          >
            {isEn ? 'View Lookbook' : 'Xem Lookbook'}
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenBundleBuilder}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-[#E4E4E0] bg-white px-3 text-xs font-semibold text-[#141413] transition-colors hover:border-[#141413] sm:flex-initial dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#52525B]"
          >
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            {isEn ? 'Build 2–3 Tee Combo' : 'Phối Combo 2–3 áo'}
          </button>
          <button
            type="button"
            onClick={onOpenPrintStudio}
            className="inline-flex h-9 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-[#1D4ED8] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#1E40AF] sm:flex-initial"
          >
            <Paintbrush className="h-3.5 w-3.5" aria-hidden="true" />
            {isEn ? 'Custom Print Studio' : 'Thiết kế áo in riêng'}
          </button>
          <button
            type="button"
            onClick={() => setIsOpen((v) => !v)}
            aria-expanded={isOpen}
            aria-controls="lookbook-dropdown-panel"
            aria-label={
              isOpen
                ? isEn
                  ? 'Collapse Lookbook'
                  : 'Thu gọn Lookbook phối đồ'
                : isEn
                  ? 'Expand Lookbook'
                  : 'Mở rộng Lookbook phối đồ'
            }
            className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#E4E4E0] bg-white text-[#141413] transition-colors hover:border-[#141413] md:inline-flex dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:border-[#52525B]"
          >
            <ChevronDown
              className={`h-4 w-4 transition-transform duration-300 ${isOpen ? 'rotate-180 text-[#1D4ED8] dark:text-blue-400' : ''}`}
              aria-hidden="true"
            />
          </button>
        </div>
      </div>

      {/* Desktop inline collapsible 3-column Lookbook */}
      <div
        id="lookbook-dropdown-panel"
        className="soi-collapse hidden md:grid"
        data-open={isOpen ? 'true' : 'false'}
        aria-hidden={!isOpen}
      >
        <div className="soi-collapse-inner">
          <div
            className={`grid gap-5 pt-6 ${
              resolvedLooks.length === 1
                ? 'mx-auto max-w-md grid-cols-1'
                : resolvedLooks.length === 2
                  ? 'mx-auto max-w-3xl grid-cols-2'
                  : resolvedLooks.length === 3
                    ? 'grid-cols-2 md:grid-cols-3'
                    : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4'
            }`}
          >
            {resolvedLooks.map((entry, idx) => renderLookCard(entry, idx, true))}
          </div>

          {lookbookProducts.length > 0 && (
            <div className="mt-6 border-t border-black/8 pt-5 dark:border-[#27272A]">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-[#141413] dark:text-[#FAFAFA]">
                  {isEn ? 'Featured in Lookbook' : 'Sản phẩm trong bài'}
                </h3>
                <span className="text-xs text-[#52525B] tabular-nums dark:text-[#A1A1AA]">
                  {isEn ? `${lookbookProducts.length} styles` : `${lookbookProducts.length} mẫu`}
                </span>
              </div>
              <div
                className={`mt-3 grid gap-5 ${
                  lookbookProducts.length === 2
                    ? 'mx-auto max-w-3xl grid-cols-2'
                    : lookbookProducts.length === 3
                      ? 'grid-cols-2 md:grid-cols-3'
                      : 'grid-cols-2 md:grid-cols-3 lg:grid-cols-4'
                }`}
              >
                {lookbookProducts.map((item, idx) => (
                  <article
                    key={item.id}
                    style={{ '--soi-stagger-index': clampStaggerIndex(idx, 6) } as React.CSSProperties}
                    className="soi-stagger-item group flex items-center gap-3 rounded-lg border border-black/8 bg-white p-2.5 dark:border-[#27272A] dark:bg-[#111113]"
                  >
                    <button
                      type="button"
                      onClick={() => onOpenProduct(item.id)}
                      aria-label={isEn ? `View ${item.name}` : `Xem ${item.name}`}
                      className="relative h-20 w-16 shrink-0 overflow-hidden rounded-md bg-[#F2F0EC] dark:bg-[#18181B]"
                    >
                      <ProductImage
                        src={item.imageUrl}
                        secondarySrc={item.secondaryImageUrl}
                        alt={item.name}
                        className="h-full w-full object-cover"
                      />
                    </button>
                    <div className="flex min-w-0 flex-1 flex-col">
                      <button
                        type="button"
                        onClick={() => onOpenProduct(item.id)}
                        className="truncate text-left text-xs font-medium text-[#141413] hover:underline dark:text-[#FAFAFA]"
                      >
                        {item.name}
                      </button>
                      <span className="mt-1 text-xs font-semibold text-[#141413] tabular-nums dark:text-[#FAFAFA]">
                        {formatPrice(item.price)}
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          addToCart(
                            item,
                            item.sizes?.[1] || item.sizes?.[0] || 'M',
                            item.colors?.[0]?.name || 'Mặc định',
                            1,
                          )
                        }
                        className="mt-2 inline-flex min-h-[28px] w-fit items-center gap-1 rounded-md border border-black/15 bg-white px-2.5 text-[11px] font-medium text-[#141413] transition-colors hover:bg-[#141413] hover:text-white dark:border-[#27272A] dark:bg-[#18181B] dark:text-[#FAFAFA] dark:hover:bg-[#FAFAFA] dark:hover:text-[#09090B]"
                      >
                        <Plus className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                        {isEn ? 'Add to Bag' : 'Thêm vào giỏ'}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Lookbook Popup Sheet */}
      <MobileSheet
        open={mobileSheetOpen}
        onClose={() => setMobileSheetOpen(false)}
        title={isEn ? 'Lookbook Sets' : 'Lookbook phối sẵn'}
        subtitle={
          isEn
            ? `${shopInfo.combo2DiscountPct}%–${shopInfo.combo3DiscountPct}% Combo · Tap numbered pins to inspect pieces`
            : `Combo ${shopInfo.combo2DiscountPct}%–${shopInfo.combo3DiscountPct}% · Chạm số trên ảnh để đổi món`
        }
      >
        <div className="mb-3 grid grid-cols-3 gap-1.5 rounded-xl bg-[#EFEFEA] p-1 dark:bg-[#18181B]">
          {resolvedLooks.map(({ look }, idx) => (
            <button
              key={look.id}
              type="button"
              onClick={() => setMobileLookIdx(idx)}
              className={`min-h-[34px] truncate rounded-lg px-2 text-[11px] font-semibold transition-colors ${
                mobileLookIdx === idx
                  ? 'bg-white text-[#141413] shadow-xs dark:bg-[#FAFAFA] dark:text-[#09090B]'
                  : 'text-[#52525B] dark:text-[#A1A1AA]'
              }`}
            >
              {look.title}
            </button>
          ))}
        </div>
        {activeMobileEntry && renderLookCard(activeMobileEntry, 0, false)}
      </MobileSheet>
    </section>
  );
}
