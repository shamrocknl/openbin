import {Apple, Archive, Baby, Bike, Book, Box, Boxes, Briefcase, Camera, Car, Cat,Coffee, Container, Dog, DoorClosed, Gift, Hammer, 
  Heart, Home, Laptop, Leaf, Library, Lightbulb,
  type LucideIcon,Music,
  Package, Paintbrush, Plane, Refrigerator, Rows3, 
  Scissors, Shirt, ShoppingBag, SprayCan, Star, Tag, Utensils, Wine, Wrench, 
} from 'lucide-react';

export const ICON_MAP: Record<string, LucideIcon> = {
  Package, Box, Archive, Wrench, Shirt, Book, Utensils, Laptop, Camera, Music,
  Heart, Star, Home, Car, Bike, Plane, Briefcase, ShoppingBag, Gift, Lightbulb,
  Scissors, Hammer, Paintbrush, Leaf, Apple, Coffee, Wine, Baby, Dog, Cat,
  Boxes, Container, DoorClosed, Library, Refrigerator, Rows3, SprayCan, Tag,
};

export const ICON_NAMES = Object.keys(ICON_MAP);

export const DEFAULT_ICON = 'Package';

export function resolveIcon(name: string): LucideIcon {
  return ICON_MAP[name] || ICON_MAP[DEFAULT_ICON];
}

/**
 * Icon for a bin: the bin's own icon wins; when it is still the default
 * (never chosen), the bin type's icon is used.
 */
export function resolveBinIcon(bin: { icon: string; type_icon?: string | null }): LucideIcon {
  if ((!bin.icon || bin.icon === DEFAULT_ICON) && bin.type_icon) return resolveIcon(bin.type_icon);
  return resolveIcon(bin.icon);
}
