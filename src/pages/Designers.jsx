import React, { useEffect, useState, useRef, useMemo } from "react";
import { supabase } from "../supabaseClient";
import { resolveMediaUrl } from "../utils/r2Storage";
import {
  Search,
  MapPin,
  Star,
  Clock,
  Tag,
  Layout,
  Building,
  Home,
  CheckCircle,
  ArrowRight,
  ChevronDown,
  Globe,
  Building2,
  Navigation,
  Loader2,
  X,
  SlidersHorizontal,
  Briefcase,
  Award,
  Filter,
  RotateCcw,
  Sparkles,
  ArrowUpDown,
  Check,
} from "lucide-react";
import toast from "react-hot-toast";
import { Link, useSearchParams, useNavigate } from "react-router-dom";
import SkeletonCard from "../components/SkeletonCard";
import { motion, AnimatePresence } from "framer-motion";
import { useCurrentUser, useUserProfile } from "../hooks/useAuth";
import { useGeolocation, DEFAULT_COORDINATES } from "../hooks/useGeolocation";
import { isDesignerPubliclyEligible } from "../utils/designerVisibility";
import { PUBLIC_DESIGNER_CARD_COLUMNS } from "../utils/publicDesignerVideo";

// Haversine distance calculation helper (in meters)
const getDistanceBetweenCoords = (lat1, lon1, lat2, lon2) => {
  const R = 6371000; // meters
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
};

// --- CUSTOM CITY DROPDOWN COMPONENT WITH LOCATION ICONS ---
const CityDropdown = ({ selectedCity, setSelectedCity, cities }) => {
  const [isOpen, setIsOpen] = useState(false);
  const dropdownRef = useRef(null);

  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const getCityIcon = (city) => {
    if (city === "All") return <Globe size={16} className={selectedCity === city ? "text-brand-accent" : "text-gray-400"} />;
    return <Building2 size={16} className={selectedCity === city ? "text-brand-accent" : "text-gray-400"} />;
  };

  return (
    <div className="w-full xl:w-52 relative" ref={dropdownRef}>
      <button
        type="button"
        aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}
        className={`w-full bg-gray-50 border rounded-xl py-3 px-4 flex items-center justify-between text-sm font-medium text-gray-900 transition-all cursor-pointer ${
          isOpen || selectedCity !== "All"
            ? "border-brand-accent ring-2 ring-brand-accent/20 bg-white"
            : "border-gray-200 hover:border-gray-300"
        }`}
      >
        <div className="flex items-center gap-2.5 truncate">
          <MapPin size={18} className={selectedCity !== "All" ? "text-brand-accent" : "text-gray-500"} />
          <span className={selectedCity !== "All" ? "font-bold text-brand-accent" : "text-gray-700"}>
            {selectedCity === "All" ? "All Cities" : selectedCity}
          </span>
        </div>
        <ChevronDown size={16} className={`text-gray-400 transition-transform duration-200 ${isOpen ? "rotate-180 text-brand-accent" : ""}`} />
      </button>

      {isOpen && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-white border border-gray-100 rounded-2xl shadow-2xl p-1.5 z-50 animate-in fade-in zoom-in-95 duration-200 max-h-60 overflow-y-auto">
          {cities.map((city) => {
            const isSelected = selectedCity === city;
            return (
              <button
                key={city}
                type="button"
                onClick={() => {
                  setSelectedCity(city);
                  setIsOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm font-medium transition-all text-left ${
                  isSelected
                    ? "bg-brand-accent/10 text-brand-accent font-bold"
                    : "text-gray-700 hover:bg-gray-50 hover:text-gray-900"
                }`}
              >
                {getCityIcon(city)}
                <span className="flex-1">{city === "All" ? "All Cities" : city}</span>
                {isSelected && <CheckCircle size={14} className="text-brand-accent ml-auto shrink-0" />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

const Designers = ({
  formattedCity,
  city,
  initialCity,
  category,
  mappedCategory,
  initialCategory,
  hideHeader = false,
} = {}) => {
  const propCity = formattedCity || city || initialCity;
  const propCategory = mappedCategory || category || initialCategory;

  const { data: user } = useCurrentUser();
  const { data: profile } = useUserProfile(user?.id);
  const { getPosition, coordinates, permissionDenied } = useGeolocation();
  const navigate = useNavigate();

  const [designers, setDesigners] = useState([]);
  const [loading, setLoading] = useState(true);
  const [searchParams] = useSearchParams();

  // PRIMARY FILTERS & SORTING
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCity, setSelectedCity] = useState(() => propCity || profile?.city || "All");
  const [selectedType, setSelectedType] = useState(() => propCategory || "All");
  const [sortBy, setSortBy] = useState("featured"); // "featured", "distance", "rating", "experience"

  // PAGINATION
  const PAGE_SIZE = 20;
  const [page, setPage] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  // USER GEOLOCATION COORDINATES FOR DISTANCE CALCULATION
  const [userCoords, setUserCoords] = useState(null);
  const [geoLoading, setGeoLoading] = useState(false);

  // ADVANCED FILTERS
  const [radiusKm, setRadiusKm] = useState(50);
  const [minRating, setMinRating] = useState(0);
  const [minExperience, setMinExperience] = useState(0);
  const [minProjects, setMinProjects] = useState(0);
  const filterTrigger = useRef(null);
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  // COMPARE TOOL STATE
  const [isCompareMode, setIsCompareMode] = useState(false);
  const [selectedCompareIds, setSelectedCompareIds] = useState([]);
  const compareToggle = useRef(null);
  const previousCompareMode = useRef(isCompareMode);

  useEffect(() => {
    if (previousCompareMode.current !== isCompareMode) {
      compareToggle.current?.focus({ preventScroll: true });
      previousCompareMode.current = isCompareMode;
    }
  }, [isCompareMode]);

  const cities = [
    "All",
    "Hyderabad",
    "Bangalore",
    "Mumbai",
    "Delhi",
    "Chennai",
    "Kolkata",
    ...(propCity && !["All", "Hyderabad", "Bangalore", "Mumbai", "Delhi", "Chennai", "Kolkata"].includes(propCity) ? [propCity] : []),
    ...(profile?.city && !["Hyderabad", "Bangalore", "Mumbai", "Delhi", "Chennai", "Kolkata", propCity].includes(profile.city) ? [profile.city] : []),
  ];

  const categoryPills = [
    { label: "All Categories", value: "All" },
    { label: "Interior", value: "interior" },
    { label: "Commercial", value: "commercial" },
  ];

  const radiusOptions = [
    { label: "5 km", value: 5 },
    { label: "10 km", value: 10 },
    { label: "25 km", value: 25 },
    { label: "50 km", value: 50 },
    { label: "100 km", value: 100 },
  ];

  const ratingOptions = [
    { label: "All Ratings", value: 0 },
    { label: "4.0+ Stars", value: 4.0 },
    { label: "4.5+ Stars", value: 4.5 },
    { label: "4.8+ Stars", value: 4.8 },
  ];

  const experienceOptions = [
    { label: "Any Experience", value: 0 },
    { label: "2+ Years", value: 2 },
    { label: "5+ Years", value: 5 },
    { label: "10+ Years", value: 10 },
  ];

  const projectCountOptions = [
    { label: "Any Count", value: 0 },
    { label: "5+ Projects", value: 5 },
    { label: "10+ Projects", value: 10 },
    { label: "25+ Projects", value: 25 },
  ];

  const isFirstMount = useRef(true);

  useEffect(() => {
    if (propCity) {
      setSelectedCity(propCity);
    } else if (profile?.city) {
      setSelectedCity(profile.city);
    }
  }, [propCity, profile?.city]);

  useEffect(() => {
    if (propCategory) {
      setSelectedType(propCategory);
    }
  }, [propCategory]);

  const searchParamsString = searchParams.toString();
  useEffect(() => {
    const categoryParam = searchParams.get("category");
    if (categoryParam) setSelectedType(categoryParam);
    fetchDesigners(0, false);
  }, [searchParamsString]);

  // Reset to page 0 automatically whenever search text, city, or category filters change
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    const timer = setTimeout(() => {
      fetchDesigners(0, false, userCoords, sortBy, radiusKm, selectedCity, selectedType, searchTerm);
    }, 250);
    return () => clearTimeout(timer);
  }, [selectedCity, selectedType, searchTerm]);

  const fetchDesigners = async (
    targetPage = 0,
    append = false,
    activeCoords = userCoords,
    activeSort = sortBy,
    activeRadius = radiusKm,
    activeCity = selectedCity,
    activeType = selectedType,
    activeSearch = searchTerm
  ) => {
    if (append) {
      setLoadingMore(true);
    } else {
      setLoading(true);
    }
    try {
      const from = targetPage * PAGE_SIZE;
      const to = from + PAGE_SIZE - 1;

      let validDesigners = null;
      let hasNextPage = false;

      // When sorting by distance with coordinates, attempt PostGIS RPC
      if (
        activeSort === "distance" &&
        activeCoords?.latitude != null &&
        activeCoords?.longitude != null &&
        typeof supabase?.rpc === "function"
      ) {
        try {
          const { data: rpcData, error: rpcError } = await supabase.rpc(
            "get_nearby_designers",
            {
              user_lat: activeCoords.latitude,
              user_lng: activeCoords.longitude,
              radius_km: activeRadius || 50,
              filter_city:
                activeCity === "All" || activeCity === "Other"
                  ? null
                  : activeCity,
              filter_category:
                activeType === "All" || activeType?.toLowerCase() === "all" ? null : activeType,
              page_limit: PAGE_SIZE + 1,
              page_offset: from,
            }
          );
          if (!rpcError && Array.isArray(rpcData) && rpcData.length > 0) {
            hasNextPage = rpcData.length > PAGE_SIZE;
            validDesigners = hasNextPage ? rpcData.slice(0, PAGE_SIZE) : rpcData;
          }
        } catch {
          // Graceful fallback to client query
        }
      }

      if (!validDesigners) {
        let query = supabase
          .from("designers")
          .select(PUBLIC_DESIGNER_CARD_COLUMNS)
          .eq("is_verified", true)
          .eq("is_public", true)
          .eq("is_subscription_active", true);

        // Server-side filtering by city if specified
        if (activeCity && activeCity !== "All" && activeCity !== "Other") {
          const normCity = activeCity.toLowerCase().trim();
          if (normCity === "bangalore" || normCity === "bengaluru") {
            if (typeof query.or === "function") {
              query = query.or("city.ilike.%bangalore%,city.ilike.%bengaluru%");
            }
          } else if (typeof query.ilike === "function") {
            query = query.ilike("city", `%${activeCity}%`);
          }
        }

        // Server-side filtering by category if specified
        if (activeType && activeType !== "All" && activeType?.toLowerCase() !== "all") {
          if (typeof query.or === "function") {
            query = query.or(`designer_type.eq.${activeType.toLowerCase()},designer_type.eq.both`);
          }
        }

        // Server-side filtering by search term if specified
        if (activeSearch && activeSearch.trim() && typeof query.ilike === "function") {
          query = query.ilike("name", `%${activeSearch.trim()}%`);
        }

        // Deterministic ordering: priority_score DESC, rating_avg DESC, id ASC
        query = query
          .order("priority_score", { ascending: false })
          .order("rating_avg", { ascending: false })
          .order("id", { ascending: true });

        // Query PAGE_SIZE + 1 to detect hasNextPage cleanly
        if (typeof query.range === "function") {
          query = query.range(from, to + 1);
        }

        const { data, error } = await query;

        if (error) throw error;

        // Filter out Expired Profiles
        const now = new Date();
        const eligible = (data || []).filter((designer) =>
          isDesignerPubliclyEligible(designer, now)
        );

        hasNextPage = eligible.length > PAGE_SIZE;
        validDesigners = hasNextPage ? eligible.slice(0, PAGE_SIZE) : eligible;

        // Sort Active Featured Designers to top with deterministic tiebreaker
        validDesigners.sort((a, b) => {
          const isAFeatured =
            a.featured_status === "featured" &&
            a.featured_expiry &&
            new Date(a.featured_expiry) > now;
          const isBFeatured =
            b.featured_status === "featured" &&
            b.featured_expiry &&
            new Date(b.featured_expiry) > now;

          if (isAFeatured && !isBFeatured) return -1;
          if (!isAFeatured && isBFeatured) return 1;
          return (
            (Number(b.priority_score) || 0) -
              (Number(a.priority_score) || 0) ||
            (Number(b.rating_avg) || 0) - (Number(a.rating_avg) || 0) ||
            String(a.id).localeCompare(String(b.id))
          );
        });
      }

      if (append) {
        setDesigners((prev) => [...prev, ...validDesigners]);
      } else {
        setDesigners(validDesigners);
      }

      setPage(targetPage);
      setHasMore(hasNextPage || (validDesigners || []).length === PAGE_SIZE);
    } catch (error) {
      console.error("Error fetching designers:", error.message);
      if (!append) setDesigners([]);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  // Trigger Geolocation API and query nearby designers via RPC or sort by distance
  const handleSortChange = async (newSort) => {
    setSortBy(newSort);
    if (newSort === "distance") {
      setGeoLoading(true);
      try {
        const coords = await getPosition();
        setUserCoords(coords);
        toast.success(
          coords?.approximate
            ? "Sorting by distance (approximate location from network)!"
            : coords?.isFallback
            ? "Sorting by distance from default location (Hyderabad)!"
            : "Sorting by distance from your location!"
        );
        fetchDesigners(0, false, coords, "distance");
      } catch (err) {
        toast.error("Could not obtain location for distance sorting.");
      } finally {
        setGeoLoading(false);
      }
    } else {
      fetchDesigners(0, false, userCoords, newSort);
    }
  };

  // Legacy compat support if invoked
  const handleFindNearby = async (targetRadiusKm = radiusKm) => {
    await handleSortChange("distance");
  };

  const handleClearNearby = () => {
    setSortBy("featured");
    setUserCoords(null);
    setSelectedCity("All");
    fetchDesigners(0, false, null, "featured");
    toast.success("Distance sort cleared.");
  };

  const handleRadiusChange = (newRadius) => {
    setRadiusKm(newRadius);
    if (sortBy === "distance" && userCoords) {
      fetchDesigners(0, false, userCoords, "distance", newRadius);
    }
  };

  // Compare selection toggle (Max 3)
  const toggleCompareDesigner = (designerId, e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const strId = String(designerId);
    setSelectedCompareIds((prev) => {
      if (prev.includes(strId)) {
        return prev.filter((id) => id !== strId);
      }
      if (prev.length >= 3) {
        toast.error("You can compare up to 3 designers at a time.");
        return prev;
      }
      return [...prev, strId];
    });
  };

  // Client-side composite filtering across Category, City, Rating, Experience, Projects & Search, plus Distance Calculation & Sorting
  const filteredDesigners = useMemo(() => {
    const list = (designers || []).filter((designer) => {
      if (!designer) return false;
      // 1. Search Query
      const name = (designer.name || "").toLowerCase();
      const search = (searchTerm || "").toLowerCase().trim();
      const matchesSearch =
        !search ||
        name.includes(search) ||
        (Array.isArray(designer.style_tags) &&
          designer.style_tags.some((tag) =>
            (tag || "").toLowerCase().includes(search)
          ));

      // 2. City (with case-insensitive matching & Bangalore/Bengaluru equivalence)
      const matchesCity = (() => {
        if (selectedCity === "All" || selectedCity === "Other") return true;
        if (!designer.city) return false;
        const dCity = designer.city.toLowerCase().trim();
        const sCity = selectedCity.toLowerCase().trim();
        if (dCity === sCity) return true;
        const isDBangalore = dCity === "bangalore" || dCity === "bengaluru";
        const isSBangalore = sCity === "bangalore" || sCity === "bengaluru";
        return isDBangalore && isSBangalore;
      })();

      // 3. Category / Designer Type
      const matchesType =
        selectedType === "All" ||
        selectedType.toLowerCase() === "all" ||
        (designer.designer_type && designer.designer_type.toLowerCase() === selectedType.toLowerCase()) ||
        designer.designer_type === "both";

      // 4. Minimum Rating
      const rating = Number(designer.rating_avg) || 0;
      const matchesRating = minRating === 0 || rating >= minRating;

      // 5. Minimum Experience
      const experience = Number(designer.experience_years) || 0;
      const matchesExperience = minExperience === 0 || experience >= minExperience;

      // 6. Minimum Projects Completed
      const projects = Number(designer.projects_completed) || 0;
      const matchesProjects = minProjects === 0 || projects >= minProjects;

      return (
        matchesSearch &&
        matchesCity &&
        matchesType &&
        matchesRating &&
        matchesExperience &&
        matchesProjects
      );
    });

    // Compute distance if user coordinates are active
    const enrichedList = list.map((d) => {
      let distanceMeters = d.dist_meters != null ? d.dist_meters : null;
      if (
        distanceMeters == null &&
        userCoords?.latitude != null &&
        userCoords?.longitude != null &&
        d.service_area_lat != null &&
        d.service_area_lng != null
      ) {
        const dLat = parseFloat(d.service_area_lat);
        const dLng = parseFloat(d.service_area_lng);
        // Exclude 0,0 default / unset coordinates or invalid numbers
        if (!isNaN(dLat) && !isNaN(dLng) && (Math.abs(dLat) > 0.0001 || Math.abs(dLng) > 0.0001)) {
          distanceMeters = getDistanceBetweenCoords(
            userCoords.latitude,
            userCoords.longitude,
            dLat,
            dLng
          );
        }
      }
      return { ...d, dist_meters: distanceMeters };
    });

    // Apply Sorting with deterministic fallback condition
    if (sortBy === "distance") {
      enrichedList.sort((a, b) => {
        if (a.dist_meters == null && b.dist_meters == null) {
          return String(a.id).localeCompare(String(b.id));
        }
        if (a.dist_meters == null) return 1;
        if (b.dist_meters == null) return -1;
        return a.dist_meters - b.dist_meters || String(a.id).localeCompare(String(b.id));
      });
    } else if (sortBy === "rating") {
      enrichedList.sort(
        (a, b) =>
          (Number(b.rating_avg) || 0) - (Number(a.rating_avg) || 0) ||
          String(a.id).localeCompare(String(b.id))
      );
    } else if (sortBy === "experience") {
      enrichedList.sort(
        (a, b) =>
          (Number(b.experience_years) || 0) - (Number(a.experience_years) || 0) ||
          String(a.id).localeCompare(String(b.id))
      );
    } else {
      // "featured" default sorting
      enrichedList.sort((a, b) => {
        const now = new Date();
        const isAFeatured =
          a.featured_status === "featured" &&
          a.featured_expiry &&
          new Date(a.featured_expiry) > now;
        const isBFeatured =
          b.featured_status === "featured" &&
          b.featured_expiry &&
          new Date(b.featured_expiry) > now;

        if (isAFeatured && !isBFeatured) return -1;
        if (!isAFeatured && isBFeatured) return 1;
        return (
          (Number(b.priority_score) || 0) - (Number(a.priority_score) || 0) ||
          (Number(b.rating_avg) || 0) - (Number(a.rating_avg) || 0) ||
          String(a.id).localeCompare(String(b.id))
        );
      });
    }

    return enrichedList;
  }, [designers, searchTerm, selectedCity, selectedType, minRating, minExperience, minProjects, userCoords, sortBy]);

  // Count active non-default advanced filters
  const activeAdvancedFilterCount = useMemo(() => {
    let count = 0;
    if (minRating > 0) count++;
    if (minExperience > 0) count++;
    if (minProjects > 0) count++;
    if (sortBy === "distance") count++;
    return count;
  }, [minRating, minExperience, minProjects, sortBy]);

  const mobileFilterCount = activeAdvancedFilterCount
    + Number(selectedCity !== "All") + Number(selectedType.toLowerCase() !== "all")
    + Number(sortBy !== "featured" && sortBy !== "distance") + Number(radiusKm !== 50);

  // Handle Clear Filters
  const clearFilters = () => {
    setSearchTerm("");
    setSelectedCity("All");
    setSelectedType("All");
    setMinRating(0);
    setMinExperience(0);
    setMinProjects(0);
    setRadiusKm(50);
    setSortBy("featured");
    setUserCoords(null);
  };

  return (
    <div className="min-h-screen bg-gray-50 px-4 pt-6 pb-20 md:px-8 md:pt-10 md:pb-24">
      {/* HEADER */}
      {!hideHeader && (
        <div className="max-w-7xl mx-auto mb-5 md:mb-10 text-center">
          <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold text-gray-900 mb-4 animate-fade-in">
            Find Your Perfect <span className="text-orange-600">Designer</span>
          </h1>
          <p className="text-gray-500 text-base sm:text-lg max-w-2xl mx-auto">
            Browse verified top-tier designers for your dream home or office space.
          </p>
        </div>
      )}

      {/* FILTER CONTROL CARD */}
      <div className="max-w-7xl mx-auto bg-white border border-gray-200 rounded-2xl xl:rounded-3xl p-2.5 sm:p-3 xl:p-5 mb-4 xl:mb-8 shadow-sm relative xl:sticky xl:top-20 z-30 bg-white/95">
        {/* ROW 1: SEARCH, CATEGORY PILLS, CITY, & ADVANCED TOGGLE */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] xl:flex items-center gap-2 xl:gap-3">
          {/* Search Input */}
          <div className="flex-1 relative min-w-0">
            <Search
              className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400"
              size={18}
            />
            <input
              type="text"
              aria-label="Search by name or style" placeholder="Search by name or style"
              className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 pl-11 pr-8 text-sm text-gray-900 focus:outline-none focus:border-brand-accent focus:bg-white transition-all min-h-[46px]"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
            {searchTerm && (
              <button
                type="button"
                aria-label="Clear search" onClick={() => setSearchTerm("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-gray-400 hover:text-gray-600 rounded-full"
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Advanced Filter Toggle Button */}
          <button
            type="button"
            ref={filterTrigger} aria-expanded={showAdvancedFilters} aria-controls={showAdvancedFilters ? "designer-filter-options advanced-designer-filters" : "designer-filter-options"} onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            className={`xl:order-last px-3 xl:px-4 py-3 rounded-xl border text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer min-h-[46px] shrink-0 ${
              showAdvancedFilters || activeAdvancedFilterCount > 0
                ? "bg-brand-accent/10 border-brand-accent text-orange-700"
                : "bg-gray-50 border-gray-200 text-gray-700 hover:bg-gray-100 hover:border-gray-300"
            }`}
          >
            <SlidersHorizontal size={16} />
            <span>Filters</span>
            {mobileFilterCount > 0 && (
              <span className="w-5 h-5 rounded-full bg-brand-accent text-gray-900 text-[11px] font-bold flex items-center justify-center">
                {mobileFilterCount}
              </span>
            )}
            <ChevronDown
              size={14}
              className={`transition-transform duration-200 ${showAdvancedFilters ? "rotate-180" : ""}`}
            />
          </button>
          <div id="designer-filter-options" className={`col-span-full min-w-0 gap-2 xl:contents ${showAdvancedFilters ? "grid grid-cols-1 sm:grid-cols-2" : "hidden"}`}>
            {/* Category Tabs/Pills */}
            <div className="col-span-full flex items-center gap-1 p-1 bg-gray-100/80 rounded-xl border border-gray-200 shrink-0 overflow-x-auto">
              {categoryPills.map((pill) => {
                const active = selectedType.toLowerCase() === pill.value.toLowerCase();
                return (
                  <button
                    key={pill.value}
                    aria-pressed={active}
                    type="button"
                    onClick={() => setSelectedType(pill.value)}
                    className={`flex-1 xl:flex-none px-2 sm:px-3.5 py-2 min-h-10 sm:min-h-0 rounded-lg text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? "bg-brand-accent text-gray-900 shadow-sm"
                        : "text-gray-600 hover:text-gray-900 hover:bg-white/60"
                    }`}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* City Dropdown */}
            <CityDropdown
              selectedCity={selectedCity}
              setSelectedCity={setSelectedCity}
              cities={cities}
            />

            {/* Sort By Dropdown */}
            <div className="w-full xl:w-56 relative">
              <select
                value={sortBy}
                onChange={(e) => handleSortChange(e.target.value)}
                className="w-full bg-gray-50 border border-gray-200 rounded-xl py-3 px-4 text-sm font-semibold text-gray-900 focus:outline-none focus:border-brand-accent cursor-pointer min-h-[46px]"
                aria-label="Sort Designers"
              >
                <option value="featured">Sort by: Featured First</option>
                <option value="distance">Sort by: Distance (Near to Far)</option>
                <option value="rating">Sort by: Highest Rating</option>
                <option value="experience">Sort by: Most Experience</option>
              </select>
            </div>
          </div>
        </div>

        {/* ROW 2: ADVANCED FILTERS DRAWER */}
        <AnimatePresence>
          {showAdvancedFilters && (
            <motion.div id="advanced-designer-filters"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.25 }}
              className="overflow-hidden border-t border-gray-100 mt-3 pt-3"
            >
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-2 sm:gap-4">
                {/* Distance Radius */}
                <div className="space-y-1.5">
                  <label htmlFor="filter-radiusKm" className="text-xs font-bold text-gray-600 flex items-center gap-1.5">
                    <Navigation size={13} className="text-brand-accent" />
                    Distance Radius
                  </label>
                  <select id="filter-radiusKm"
                    value={radiusKm}
                    onChange={(e) => handleRadiusChange(Number(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-900 focus:outline-none focus:border-brand-accent cursor-pointer"
                  >
                    {radiusOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        Within {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Minimum Rating */}
                <div className="space-y-1.5">
                  <label htmlFor="filter-minRating" className="text-xs font-bold text-gray-600 flex items-center gap-1.5">
                    <Star size={13} className="text-yellow-500" />
                    Minimum Rating
                  </label>
                  <select id="filter-minRating"
                    value={minRating}
                    onChange={(e) => setMinRating(Number(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-900 focus:outline-none focus:border-brand-accent cursor-pointer"
                  >
                    {ratingOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Experience */}
                <div className="space-y-1.5">
                  <label htmlFor="filter-minExperience" className="text-xs font-bold text-gray-600 flex items-center gap-1.5">
                    <Clock size={13} className="text-brand-accent" />
                    Experience
                  </label>
                  <select id="filter-minExperience"
                    value={minExperience}
                    onChange={(e) => setMinExperience(Number(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-900 focus:outline-none focus:border-brand-accent cursor-pointer"
                  >
                    {experienceOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Projects Completed */}
                <div className="space-y-1.5">
                  <label htmlFor="filter-minProjects" className="text-xs font-bold text-gray-600 flex items-center gap-1.5">
                    <Award size={13} className="text-brand-accent" />
                    Completed Projects
                  </label>
                  <select id="filter-minProjects"
                    value={minProjects}
                    onChange={(e) => setMinProjects(Number(e.target.value))}
                    className="w-full bg-gray-50 border border-gray-200 rounded-xl px-3 py-2.5 text-sm font-semibold text-gray-900 focus:outline-none focus:border-brand-accent cursor-pointer"
                  >
                    {projectCountOptions.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <button type="button" className="mt-3 w-full rounded-xl bg-gray-900 py-3 text-sm font-bold text-white xl:hidden" onClick={() => {
                setShowAdvancedFilters(false);
                filterTrigger.current?.focus();
              }}>Show results</button>
              {/* Reset All Advanced Filters Bar */}
              {activeAdvancedFilterCount > 0 && (
                <div className="flex justify-end mt-4 pt-3 border-t border-gray-100">
                  <button
                    type="button"
                    onClick={() => {
                      setMinRating(0);
                      setMinExperience(0);
                      setMinProjects(0);
                      setRadiusKm(50);
                    }}
                    className="text-xs font-bold text-gray-500 hover:text-brand-accent flex items-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <RotateCcw size={12} />
                    Reset Advanced Filters
                  </button>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Distance status badge */}
      {sortBy === "distance" && (
        <div className="max-w-7xl mx-auto mb-4 flex items-center gap-2 text-sm text-gray-600 bg-orange-50/80 border border-orange-200/60 px-4 py-2 rounded-xl">
          <Navigation size={16} className="text-brand-accent animate-pulse" />
          <span>Sorted by distance from your location</span>
        </div>
      )}

      {/* GRID SECTION */}
      <div className="max-w-7xl mx-auto">
        {loading || geoLoading ? (
          <div role="status" aria-label="Loading designers" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <SkeletonCard key={n} />
            ))}
          </div>
        ) : (filteredDesigners?.length || 0) === 0 ? (
          /* POLISHED EMPTY STATE */
          <div className="col-span-full py-20 text-center flex flex-col items-center bg-white border border-gray-100 rounded-3xl p-8 shadow-xs">
            <div className="w-20 h-20 bg-orange-50 border border-orange-100 rounded-full flex items-center justify-center mb-4">
              <Search size={32} className="text-brand-accent" />
            </div>
            {selectedCity !== "All" && selectedCity !== "Other" ? (
              <>
                <h3 className="text-xl font-bold text-gray-900 mb-2">
                  No designers found in {selectedCity}
                </h3>
                <p className="text-gray-500 mb-6 text-sm">
                  We don't have registered designers matching this filter in {selectedCity} yet.
                </p>
                <button
                  onClick={() => setSelectedCity("All")}
                  className="px-6 py-2.5 bg-brand-accent text-gray-900 rounded-xl font-bold hover:bg-orange-600 transition-colors shadow-md cursor-pointer"
                >
                  View in All Cities
                </button>
              </>
            ) : (
              <>
                <h3 className="text-xl font-bold text-gray-900 mb-2">
                  No designers match your filters
                </h3>
                <p className="text-gray-500 mb-6 text-sm max-w-md">
                  {searchTerm.trim()
                     ? `No designers found matching "${searchTerm}". Try adjusting your keywords or clearing some filters.`
                    : "Try relaxing your minimum rating, experience, or completed project filters to discover more talent."}
                </p>
                <button
                  onClick={clearFilters}
                  className="px-6 py-2.5 bg-brand-accent text-gray-900 rounded-xl font-bold hover:bg-orange-600 transition-colors shadow-md cursor-pointer"
                >
                  Clear All Filters
                </button>
              </>
            )}
          </div>
        ) : (
          /* DESIGNER CARDS */
          <motion.div layout layoutDependency={filteredDesigners} className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
            <AnimatePresence>
              {filteredDesigners?.map((designer) => (
                <motion.div
                  layout
                  layoutDependency={filteredDesigners}
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.3 }}
                  key={designer?.id}
                  className="relative"
                >
                  {/* Compare Checkbox Overlay in Compare Mode */}
                  {isCompareMode && (
                    <button type="button"
                      aria-label={`Compare ${designer.name}`}
                      aria-pressed={selectedCompareIds.includes(String(designer.id))}
                      onClick={(e) => toggleCompareDesigner(designer.id, e)}
                      className={`absolute left-1.5 top-1.5 sm:left-3 sm:top-3 z-10 grid h-11 w-11 place-items-center rounded-xl cursor-pointer ${
                        selectedCompareIds.includes(String(designer.id))
                          ? "text-gray-900" : "text-transparent"
                      }`}
                    >
                      <span className={`grid size-6 place-items-center rounded-md border shadow-sm ${selectedCompareIds.includes(String(designer.id)) ? "bg-brand-accent border-orange-700" : "bg-white border-gray-400"}`}>
                        <Check size={15} strokeWidth={3} />
                      </span>
                    </button>
                  )}
                  <Link
                    to={`/designers/${designer?.id}`}
                    className={`group relative bg-white border rounded-3xl p-6 sm:p-8 hover:border-brand-accent/50 transition-[border-color,box-shadow] hover:shadow-xl flex flex-col h-full ${selectedCompareIds.includes(String(designer.id)) ? "border-brand-accent ring-1 ring-brand-accent" : "border-gray-100"}`}
                  >
                    {/* Header: Logo & Name */}
                    <div className="flex items-start gap-4 mb-4">
                      <div className="w-14 h-14 bg-gray-50 rounded-xl flex items-center justify-center text-xl font-bold text-brand-accent border border-gray-100 overflow-hidden shrink-0">
                        {designer?.logo_url ? (
                          <img
                            src={resolveMediaUrl(designer.logo_url)}
                            alt={designer?.name || "Designer"}
                            className="w-full h-full object-cover"
                            loading="lazy"
                          />
                        ) : (
                          designer?.name?.charAt(0) || "?"
                        )}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <h3 className="text-xl font-bold text-gray-900 group-hover:text-brand-accent transition-colors truncate">
                            {designer?.name || "Unnamed Designer"}
                          </h3>
                          {designer?.is_verified && (
                            <CheckCircle
                              size={16}
                              className="text-brand-accent shrink-0"
                            />
                          )}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-sm text-gray-500">
                          <MapPin size={14} className="text-gray-400" />
                          <span>{designer?.city || "Unknown City"}</span>
                          {designer?.dist_meters != null && (
                            <span className="text-xs font-semibold text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-100">
                              {(designer.dist_meters / 1000).toFixed(1)} km away
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Stats Row */}
                    <div className="grid grid-cols-2 gap-4 mb-6">
                      <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
                        <p className="text-xs text-gray-500 uppercase font-bold mb-1">
                          Rating
                        </p>
                        <div className="flex items-center gap-1 text-amber-700 font-bold">
                          <Star size={16} fill="currentColor" />{" "}
                          {(designer?.rating_avg || 0) > 0
                            ? designer.rating_avg.toFixed(1)
                            : "New"}
                        </div>
                      </div>
                      <div className="bg-gray-50/50 p-3 rounded-xl border border-gray-100">
                        <p className="text-xs text-gray-500 uppercase font-bold mb-1">
                          Experience
                        </p>
                        <div className="flex items-center gap-1 text-gray-900 font-bold">
                          <Clock size={16} className="text-brand-accent" />
                          {designer?.experience_years
                            ? `${designer.experience_years}+ Years`
                            : "Fresher"}
                        </div>
                      </div>
                    </div>

                    {/* Badge & Tags */}
                    <div className="flex-1 mb-6">
                      <div className="flex flex-wrap gap-2 mb-3">
                        {designer?.designer_type && (
                          <span
                            className={`text-[10px] uppercase font-bold px-2 py-1 rounded border flex items-center gap-1 ${
                              designer.designer_type === "commercial"
                                ? "bg-blue-500/10 text-blue-700 border-blue-500/20"
                                : designer.designer_type === "both"
                                ? "bg-purple-500/10 text-purple-700 border-purple-500/20"
                                : "bg-green-500/10 text-green-700 border-green-500/20"
                            }`}
                          >
                            {designer.designer_type === "commercial" ? (
                              <Building size={12} />
                            ) : designer.designer_type === "both" ? (
                              <Layout size={12} />
                            ) : (
                              <Home size={12} />
                            )}
                            {designer.designer_type === "commercial"
                              ? "Commercial Specialist"
                              : designer.designer_type === "both"
                              ? "Interior & Commercial"
                              : "Interior Specialist"}
                          </span>
                        )}
                        {Array.isArray(designer?.style_tags) &&
                          designer.style_tags.slice(0, 2).map((tag, i) => (
                            <span
                              key={i}
                              className="text-[10px] uppercase font-bold px-2 py-1 rounded border border-gray-200 bg-white/5 text-gray-600 flex items-center gap-1"
                            >
                              <Tag size={10} /> {tag}
                            </span>
                          ))}
                      </div>
                      <p className="text-sm font-medium text-gray-700">
                        Projects Completed: <span className="font-bold text-gray-900">{designer?.projects_completed || 0}</span>
                      </p>
                    </div>

                    {/* Action */}
                    <div className="w-full py-3 bg-white border border-brand-accent text-orange-700 rounded-xl text-center font-bold group-hover:bg-brand-accent group-hover:text-gray-900 transition-all flex items-center justify-center gap-2">
                      View Profile <ArrowRight size={18} />
                    </div>
                  </Link>
                </motion.div>
              ))}
            </AnimatePresence>
          </motion.div>
        )}

        {/* PAGINATION / LOAD MORE */}
        {!loading && !geoLoading && hasMore && (
          <div className="mt-12 text-center">
            <button
              type="button"
              onClick={() => fetchDesigners(page + 1, true)}
              disabled={loadingMore}
              className="px-8 py-3.5 bg-white border-2 border-brand-accent text-brand-accent hover:bg-brand-accent hover:text-gray-900 rounded-2xl font-bold transition-all shadow-md active:scale-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer min-h-[48px]"
            >
              {loadingMore ? (
                <>
                  <Loader2 className="animate-spin" size={18} />
                  <span>Loading more designers...</span>
                </>
              ) : (
                <span>Load More Designers</span>
              )}
            </button>
          </div>
        )}
      </div>

      <div className="fixed bottom-3 right-3 sm:bottom-6 sm:right-6 z-40">
        {isCompareMode ? (
          <div className="flex items-center gap-1 rounded-full border border-gray-200 bg-white p-1 shadow-xl">
            <button type="button" disabled={selectedCompareIds.length < 2}
              aria-label={selectedCompareIds.length < 2 ? undefined : "Compare Now"}
              onClick={() => navigate(`/compare?ids=${selectedCompareIds.join(",")}`)}
              className="flex h-11 w-44 items-center justify-center gap-2 rounded-full bg-gray-900 text-sm font-bold text-white disabled:bg-gray-100 disabled:text-gray-700">
              <span aria-live="polite">{selectedCompareIds.length < 2
                ? (selectedCompareIds.length ? "Select 1 more" : "Select 2 designers")
                : `Compare ${selectedCompareIds.length} of 3`}</span>
              {selectedCompareIds.length >= 2 && <ArrowRight size={16} />}
            </button>
            <button type="button" ref={compareToggle} aria-label="Clear selection and exit compare mode"
              onClick={() => { setSelectedCompareIds([]); setIsCompareMode(false); }}
              className="grid size-11 place-items-center rounded-full text-gray-700 hover:bg-gray-100"><X size={18} /></button>
          </div>
        ) : (
          <button type="button" ref={compareToggle} onClick={() => setIsCompareMode(true)} aria-label="Compare Designers"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-gray-900 px-5 py-3 text-sm font-bold text-white shadow-xl hover:bg-black">
            <Sparkles size={17} className="text-brand-accent" /> Compare Designers
          </button>
        )}
      </div>
    </div>
  );
};

export default Designers;
