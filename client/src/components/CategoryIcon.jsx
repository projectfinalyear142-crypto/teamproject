import { Bike, ChefHat, Droplets, GraduationCap, HelpCircle, Home, Laptop, MoreHorizontal, ShoppingBag, Sprout, Wrench, Zap } from 'lucide-react';

const icons = {
  Plumbing: Droplets,
  'Plumbing Assistance': Droplets,
  Electrical: Zap,
  'Electrical Assistance': Zap,
  'Vehicle assistance': Bike,
  'Repair & Maintenance': Wrench,
  'Household assistance': Home,
  'Household Assistance': Home,
  Education: GraduationCap,
  'Education & Tutoring': GraduationCap,
  'Errands and daily assistance': ShoppingBag,
  'Daily Living Assistance': ShoppingBag,
  Gardening: Sprout,
  'Technology assistance': Laptop,
  'Technical Assistance': Laptop,
  'Cooking and food assistance': ChefHat,
  Other: MoreHorizontal,
  'Other / Needs Review': HelpCircle,
};

export default function CategoryIcon({ category, size = 18, ...props }) {
  const Icon = icons[category] || MoreHorizontal;
  return <Icon size={size} strokeWidth={1.8} aria-hidden="true" {...props} />;
}
