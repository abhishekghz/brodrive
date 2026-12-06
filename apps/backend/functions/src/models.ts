import type { CategoryId, FareLine, ServiceType } from './fare';

export type BookingStatus =
  | 'scheduled'      // booked for later, dispatch starts 20 min before
  | 'searching'      // looking for a captain
  | 'negotiating'    // inDrive-style: captains sent counter offers
  | 'accepted'       // captain assigned, driving to pickup
  | 'arrived'        // captain at pickup, waiting for OTP
  | 'started'        // trip on
  | 'completed'
  | 'cancelled'
  | 'expired';       // nobody accepted

export const ACTIVE: BookingStatus[] = ['searching', 'negotiating', 'accepted', 'arrived', 'started'];

export type PaymentMethod = 'cash' | 'upi_direct' | 'online' | 'wallet';

export interface GeoPt { lat: number; lng: number; address: string; name?: string; placeId?: string }

export interface Booking {
  id: string;                    // BRyyMMdd-XXXX
  service: ServiceType;
  categoryId: CategoryId;
  status: BookingStatus;
  riderId: string;
  riderName: string;
  riderPhone: string;            // only shown masked to captain
  riderGender?: string;
  pickup: GeoPt;
  drop: GeoPt | null;            // null for rentals without fixed drop
  stops?: GeoPt[];
  route: { km: number; minutes: number; polyline?: string; source: 'ola' | 'estimate' };
  quote: { total: number; subtotal: number; tax: number; lines: FareLine[]; surge: number; floor: number; ceiling: number; captainEarning: number; commission: number };
  offeredFare?: number;          // rider's own price (inDrive mode)
  agreedFare?: number;           // final agreed price
  rentalPackage?: string;
  outstation?: { trip: 'oneway' | 'round'; days: number; startAt: number };
  scheduledAt?: number | null;   // ms; null = now
  payment: { method: PaymentMethod; status: 'pending' | 'paid' | 'failed' | 'refunded'; orderId?: string; paymentId?: string; paidAt?: number };
  couponCode?: string;
  safeHer?: boolean;
  shareContacts?: { name: string; phone: string }[];
  captainId?: string;
  captain?: { name: string; phone: string; photoUrl?: string; rating: number; vehicle: { regNo: string; model: string; color: string; categoryId: CategoryId } };
  dispatch: { round: number; radiusKm: number; offeredTo: string[]; lastAt: number; declinedBy: string[] };
  counters?: Record<string, { fare: number; etaMin: number; name: string; rating: number; vehicle: string; at: number }>;
  final?: { km: number; minutes: number; waitMin: number; fare: number; lines: FareLine[]; captainEarning: number; commission: number };
  cancel?: { by: 'rider' | 'captain' | 'admin' | 'system'; reason: string; fee: number; at: number };
  ratingByRider?: { stars: number; tags: string[]; comment?: string };
  ratingByCaptain?: { stars: number; tags: string[]; comment?: string };
  sosOpen?: boolean;
  createdAt: number;
  updatedAt: number;
  acceptedAt?: number;
  arrivedAt?: number;
  startedAt?: number;
  completedAt?: number;
}

export type CaptainStatus = 'draft' | 'submitted' | 'under_review' | 'approved' | 'rejected' | 'suspended';
export type DocKey = 'photo' | 'aadhaarFront' | 'aadhaarBack' | 'pan' | 'licenceFront' | 'licenceBack' | 'rc' | 'insurance' | 'permit' | 'puc' | 'fitness' | 'policeVerification' | 'vehiclePhotoFront' | 'vehiclePhotoBack';

/** Documents needed per vehicle type. Bike taxis and e-rickshaws need fewer papers. */
export const REQUIRED_DOCS: Record<CategoryId, DocKey[]> = {
  bike:  ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'puc', 'vehiclePhotoFront'],
  auto:  ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'vehiclePhotoFront'],
  erick: ['photo', 'aadhaarFront', 'aadhaarBack', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'vehiclePhotoFront'],
  mini:  ['photo', 'aadhaarFront', 'aadhaarBack', 'pan', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'policeVerification', 'vehiclePhotoFront', 'vehiclePhotoBack'],
  sedan: ['photo', 'aadhaarFront', 'aadhaarBack', 'pan', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'policeVerification', 'vehiclePhotoFront', 'vehiclePhotoBack'],
  xl:    ['photo', 'aadhaarFront', 'aadhaarBack', 'pan', 'licenceFront', 'licenceBack', 'rc', 'insurance', 'permit', 'puc', 'fitness', 'policeVerification', 'vehiclePhotoFront', 'vehiclePhotoBack'],
};

export type StaffRole = 'owner' | 'ops' | 'support' | 'finance';
