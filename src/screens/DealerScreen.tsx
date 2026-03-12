import React, { useEffect, useState } from "react";
import { Dealer, Car, User } from "../types";
import { api } from "../services/api";
import { ChevronLeft, MapPin, Phone, Star, ShieldCheck, Loader2 } from "lucide-react";
import { CarCard } from "../components/CarCard";
import { motion, AnimatePresence } from "motion/react";

interface DealerScreenProps {
  dealerId: number;
  onBack: () => void;
  onCarClick: (car: Car) => void;
  favorites: number[];
  toggleFavorite: (id: number) => void;
  t: any;
  user: User | null;
}

export const DealerScreen: React.FC<DealerScreenProps> = ({ dealerId, onBack, onCarClick, favorites, toggleFavorite, t, user }) => {
  const [dealer, setDealer] = useState<Dealer | null>(null);
  const [loading, setLoading] = useState(true);
  const [rating, setRating] = useState(0);
  const [isRating, setIsRating] = useState(false);
  const [hoveredStar, setHoveredStar] = useState(0);
  const [isFollowing, setIsFollowing] = useState(false);
  const [isFollowLoading, setIsFollowLoading] = useState(false);

  useEffect(() => {
    fetchDealer();
    if (user) {
      fetchFollowStatus();
    }
  }, [dealerId, user]);

  const fetchFollowStatus = async () => {
    try {
      const { followed } = await api.dealers.getFollowStatus(dealerId);
      setIsFollowing(followed);
    } catch (e) {
      console.error("Failed to fetch follow status");
    }
  };

  const handleFollow = async () => {
    if (!user) {
      alert("يرجى تسجيل الدخول للمتابعة");
      return;
    }
    setIsFollowLoading(true);
    try {
      const { followed } = await api.dealers.follow(dealerId);
      setIsFollowing(followed);
      fetchDealer();
    } catch (e) {
      alert("فشل تحديث المتابعة");
    } finally {
      setIsFollowLoading(false);
    }
  };

  const fetchDealer = async () => {
    try {
      const data = await api.dealers.getById(dealerId);
      setDealer(data);
    } catch (e) {
      console.error("Failed to fetch dealer");
    } finally {
      setLoading(false);
    }
  };

  const handleRate = async (value: number) => {
    if (!user) {
      alert("يرجى تسجيل الدخول للتقييم");
      return;
    }
    if (user.role === 'dealer' && user.dealerId === dealerId) {
      alert("لا يمكنك تقييم معرضك الخاص");
      return;
    }
    
    setIsRating(true);
    try {
      await api.dealers.rate(dealerId, value);
      setRating(value);
      fetchDealer(); // Refresh to get new average
    } catch (e) {
      alert("فشل إرسال التقييم");
    } finally {
      setIsRating(false);
    }
  };

  if (loading || !dealer) return null;

  return (
    <div className="bg-gray-50 min-h-screen pb-24">
      <div className="bg-white px-6 pt-6 pb-8 rounded-b-[40px] shadow-sm border-b border-gray-100">
        <button onClick={onBack} className="p-3 bg-gray-100 rounded-2xl mb-6">
          <ChevronLeft size={24} className="rtl:rotate-180" />
        </button>

        <div className="flex items-center gap-6 mb-6">
          <img src={dealer.logo} className="w-24 h-24 rounded-3xl object-cover shadow-xl" referrerPolicy="no-referrer" />
          <div>
            <div className="flex items-center gap-2 mb-1">
              <h1 className="text-2xl font-black tracking-tight">{dealer.name}</h1>
              <ShieldCheck size={20} className="text-emerald-500" />
            </div>
            <div className="flex items-center gap-3 text-sm font-bold text-gray-400">
              <div className="flex items-center gap-1 text-amber-500">
                <Star size={14} className="fill-amber-500" />
                <span>{dealer.rating ? Number(dealer.rating).toFixed(1) : "0.0"}</span>
              </div>
              <span>•</span>
              <span>{t.verifiedDealer}</span>
              {dealer.branches_count > 1 && (
                <>
                  <span>•</span>
                  <span>{dealer.branches_count} فروع</span>
                </>
              )}
              <span>•</span>
              <span className="text-emerald-500">{dealer.followers_count || 0} متابع</span>
            </div>
          </div>
        </div>

        {user && user.role !== 'dealer' && (
          <button
            onClick={handleFollow}
            disabled={isFollowLoading}
            className={`w-full mb-6 py-3 rounded-2xl font-bold transition-all flex items-center justify-center gap-2 ${
              isFollowing 
                ? "bg-gray-100 text-gray-500" 
                : "bg-emerald-500 text-white shadow-lg shadow-emerald-500/20"
            }`}
          >
            {isFollowLoading ? <Loader2 size={18} className="animate-spin" /> : (
              <>
                {isFollowing ? "إلغاء المتابعة" : "متابعة المعرض"}
              </>
            )}
          </button>
        )}

        <p className="text-gray-500 text-sm font-medium leading-relaxed mb-6">
          {dealer.description}
        </p>

        {/* Rating Section */}
        {user && user.role !== 'dealer' && (
          <div className="mb-6 p-4 bg-gray-50 rounded-2xl border border-gray-100">
            <p className="text-xs font-bold text-gray-400 uppercase mb-3">قيم هذا المعرض</p>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  onMouseEnter={() => setHoveredStar(star)}
                  onMouseLeave={() => setHoveredStar(0)}
                  onClick={() => handleRate(star)}
                  disabled={isRating}
                  className="transition-transform active:scale-90"
                >
                  <Star
                    size={24}
                    className={`${
                      (hoveredStar || rating) >= star
                        ? "text-amber-500 fill-amber-500"
                        : "text-gray-200"
                    } transition-colors`}
                  />
                </button>
              ))}
              {isRating && <Loader2 size={16} className="animate-spin text-gray-400 ml-2" />}
            </div>
          </div>
        )}

        {dealer.address && (
          <div className="flex items-center gap-2 text-gray-500 text-sm font-bold mb-6 bg-gray-50 p-4 rounded-2xl border border-gray-100">
            <MapPin size={16} className="text-gray-400" />
            <span>{dealer.address}</span>
          </div>
        )}

        <div className="flex flex-col gap-3">
          <a 
            href={`tel:${dealer.phone}`}
            className="flex-1 bg-black text-white font-bold py-4 rounded-2xl flex items-center justify-center gap-2"
          >
            <Phone size={18} />
            {t.contact}
          </a>
          {dealer.map_location_link && (
            <a 
              href={dealer.map_location_link}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 bg-gray-100 text-gray-900 font-bold py-4 rounded-2xl flex items-center justify-center gap-2"
            >
              <MapPin size={18} />
              🗺 عرض الموقع على الخريطة
            </a>
          )}
          {dealer.latitude && dealer.longitude && (
            <a 
              href={`https://www.google.com/maps/search/?api=1&query=${dealer.latitude},${dealer.longitude}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex-1 bg-emerald-50 text-emerald-600 font-bold py-4 rounded-2xl flex items-center justify-center gap-2 border border-emerald-100"
            >
              <MapPin size={18} />
              افتح الموقع على الخريطة
            </a>
          )}
        </div>
      </div>

      <div className="px-6 mt-8">
        <h2 className="text-xl font-black mb-6">{t.inventory} ({dealer.cars?.length})</h2>
        <div className="grid grid-cols-1 gap-4">
          {dealer.cars?.map((car) => (
            <CarCard
              key={car.id}
              car={car}
              onClick={() => onCarClick(car)}
              isFavorite={favorites.includes(car.id)}
              onFavoriteToggle={(e) => {
                e.stopPropagation();
                toggleFavorite(car.id);
              }}
              t={t}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

