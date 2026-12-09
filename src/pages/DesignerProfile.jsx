import YouTubePreview from "../components/YouTubePreview";
import ModalSurface from "../components/ModalSurface";
import React, { useEffect, useState, useRef } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { supabase } from "../supabaseClient";
import { resolveMediaUrl } from "../utils/r2Storage";
import toast from "react-hot-toast";


import {
  MapPin,
  Star,
  CheckCircle,
  ArrowLeft,
  ArrowRight,
  Loader2,
  Video,
  Phone,
  Mail,
  Clock,
  Layout,
  Briefcase,
  Home,
  XCircle,
  Maximize2,
  MessageSquare,
  Star as StarIcon,
  Send,
  ChevronLeft,
  ChevronRight,
  Lock,
  Play,
  X,
  Globe,
  Tag,
  FolderGit2
} from "lucide-react";
// eslint-disable-next-line no-unused-vars
import { motion } from "framer-motion";
import LeadWizardModal from "../components/LeadWizardModal";
import ProjectMaterialsList from "../components/ProjectMaterialsList";
import SEO from "../components/SEO";
import { getRoomMaterials } from "../utils/projectMaterials";
import { isDesignerPubliclyEligible } from "../utils/designerVisibility";
import { submitOrReopenInquiry } from "../services/designerInquiryService";
import {
  loadPublicDesignerVideo,
  getYouTubeEmbedUrl,
  extractYouTubeVideoId,
  PUBLIC_DESIGNER_PROFILE_COLUMNS,
} from "../utils/publicDesignerVideo";

export { extractYouTubeVideoId, getYouTubeEmbedUrl };

const parseProjectCategory = (catStr) => {
  try {
    return JSON.parse(catStr);
  } catch {
    return { categories: [catStr], description: "" };
  }
};

function PortfolioImage({ src, alt, ...props }) {
  const [failedSrc, setFailedSrc] = useState(null);
  if (!src || failedSrc === src) {
    return <span className="inline-flex items-center justify-center bg-gray-100 px-4 py-3 text-sm text-gray-600">Project image unavailable</span>;
  }
  return <img {...props} src={src} alt={alt} onError={() => setFailedSrc(src)} />;
}

// --- SUB-COMPONENT: SIMPLE PUBLIC PROJECT CARD ---
const PublicProjectCard = ({ project, onClick }) => {
  const images = [...(project.project_images || [])].sort((a, b) => {
    if (a.is_cover && !b.is_cover) return -1;
    if (!a.is_cover && b.is_cover) return 1;
    return 0;
  });
  const [currentIndex, setCurrentIndex] = useState(0);

  const nextImage = (e) => {
    e.stopPropagation();
    if (images.length > 1) setCurrentIndex((prev) => (prev + 1) % images.length);
  };
  const prevImage = (e) => {
    e.stopPropagation();
    if (images.length > 1) setCurrentIndex((prev) => (prev - 1 + images.length) % images.length);
  };

  return (
    
    <div 
      className="group cursor-pointer bg-white rounded-2xl overflow-hidden border border-gray-100 hover:border-gray-300 hover:shadow-xl transition-all duration-300 flex flex-col h-full"
      onClick={() => onClick(project)}
    >
      {/* Image Slider */}
      <div className="w-full aspect-video relative bg-gray-100 overflow-hidden shrink-0">
        <PortfolioImage
          src={resolveMediaUrl(images[currentIndex]?.image_url)}
          className="w-full h-full object-cover aspect-video transition-transform duration-300 group-hover:scale-105 hover:scale-105" 
          alt={project.title} 
          loading="lazy"
        />
        
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/10 transition-colors" />

        {images.length > 1 && (
          <>
            <button
              aria-label="Previous project image" onClick={prevImage}
              className="absolute left-3 top-1/2 -translate-y-1/2 p-3 bg-black/60 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all z-20 opacity-100 pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 shadow-sm"
            >
              <ChevronLeft size={18} />
            </button>
            <button
              aria-label="Next project image" onClick={nextImage}
              className="absolute right-3 top-1/2 -translate-y-1/2 p-3 bg-black/60 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all z-20 opacity-100 pointer-fine:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 shadow-sm"
            >
              <ChevronRight size={18} />
            </button>
            <div className="absolute bottom-3 left-0 right-0 flex justify-center gap-1.5 z-20">
              {images.map((_, idx) => (
                <div
                  key={idx}
                  className={`h-1.5 rounded-full shadow-sm transition-all duration-300 ${
                    idx === currentIndex ? "bg-white w-4" : "bg-white/50 w-1.5"
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>

      <div className="p-5 flex flex-col flex-1">
        <h3 className="text-gray-900 font-bold text-lg mb-1">
          <button type="button" className="min-h-11 text-left" onClick={(event) => { event.stopPropagation(); onClick(project); }}>
            {project.title}
          </button>
        </h3>
        {project.place && (
          <p className="text-gray-500 text-sm flex items-center gap-1.5 font-medium">
            <MapPin size={14} className="text-brand-accent" /> {project.place}
          </p>
        )}
      </div>
    </div>
  );
};

// --- SUB-COMPONENT: FULL SCREEN PROJECT DETAIL MODAL (z-[100]) ---
const ProjectDetailModal = ({ project, onClose }) => {
  const images = [...(project.project_images || [])].sort((a, b) => {
    if (a.is_cover && !b.is_cover) return -1;
    if (!a.is_cover && b.is_cover) return 1;
    return 0;
  });
  const parsedData = parseProjectCategory(project.project_category);
  const description = parsedData.description || "";
  const place = project.place || "";

  // Extract available rooms
  const roomsWithImages = [...new Set(images.map(img => img.room_category).filter(Boolean))];
  const availableRooms = roomsWithImages.length > 0 ? roomsWithImages : parsedData.categories || [];

  const [activeRoom, setActiveRoom] = useState("All");
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Filter images based on selected category
  const filteredImages = activeRoom === "All" 
    ? images 
    : images.filter(img => img.room_category === activeRoom);
  
  const displayImages = filteredImages.length > 0 ? filteredImages : images;

  const nextImage = () => {
    if (displayImages.length > 1) setCurrentIndex((prev) => (prev + 1) % displayImages.length);
  };

  const prevImage = () => {
    if (displayImages.length > 1) setCurrentIndex((prev) => (prev - 1 + displayImages.length) % displayImages.length);
  };

  const handleRoomChange = (room) => {
    setActiveRoom(room);
    setCurrentIndex(0); // Reset to first image of new category
  };

  const hasActiveRoomMaterials = activeRoom !== "All" &&
    getRoomMaterials(project.room_materials, activeRoom).length > 0;

  return (
    <ModalSurface aria-label={project.title} onDismiss={onClose} className="fixed inset-0 z-[100] bg-gray-900/80 backdrop-blur-md flex items-center justify-center p-2 md:p-6 animate-in fade-in duration-300">
      <div className="bg-white w-full max-w-[90rem] h-[95dvh] md:h-[85dvh] rounded-3xl md:rounded-[2.5rem] overflow-hidden flex flex-col-reverse md:flex-row relative shadow-2xl animate-in zoom-in-95 duration-300">
        
        {/* Close Button */}
        <button 
          aria-label="Close project" onClick={onClose}
          className="absolute top-4 right-4 md:top-6 md:right-6 z-50 p-2 bg-white text-gray-900 border border-gray-200 md:border-transparent md:bg-white/10 hover:bg-gray-100 md:hover:bg-white md:text-white md:hover:text-gray-900 rounded-full backdrop-blur-md transition-all shadow-lg"
        >
          <X size={24} />
        </button>

        {/* LEFT ASIDE: Info & Categories */}
        <div className="w-full md:w-[35%] lg:w-[30%] bg-gray-50 flex flex-col min-h-0 md:h-full overflow-y-auto border-r border-gray-200">
          <div className="p-4 sm:p-8 md:p-10 flex-1 flex flex-col">
            <h2 className="text-3xl md:text-4xl font-bold text-gray-900 leading-tight mb-4">{project.title}</h2>
            
            {place && (
              <p className="text-gray-600 font-medium flex items-center gap-2 mb-8 bg-white px-4 py-2.5 rounded-xl border border-gray-200 shadow-sm inline-flex w-fit">
                <MapPin size={18} className="text-brand-accent" /> {place}
              </p>
            )}

            {availableRooms.length > 0 && (
              <div className="mb-10">
                <h4 className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-4">Explore by Category</h4>
                <div className="flex flex-wrap gap-2">
                  <button
                    onClick={() => handleRoomChange("All")}
                    className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all border ${
                      activeRoom === "All" 
                      ? "bg-gray-900 text-white border-gray-900 shadow-md" 
                      : "bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-100"
                    }`}
                  >
                    All Photos
                  </button>
                  {availableRooms.map(room => (
                    <button
                      key={room}
                      onClick={() => handleRoomChange(room)}
                      className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all border ${
                        activeRoom === room 
                        ? "bg-brand-accent text-gray-900 border-brand-accent shadow-md"
                        : "bg-white text-gray-600 border-gray-200 hover:border-gray-300 hover:bg-gray-100"
                      }`}
                    >
                      {room}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Contextual Description vs. Materials Block */}
            <div className="mt-auto pt-8 border-t border-gray-200">
              {hasActiveRoomMaterials ? (
                <ProjectMaterialsList roomMaterials={project.room_materials} room={activeRoom} />
              ) : description ? (
                <div>
                  <h4 className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-4">
                    Project Details
                  </h4>
                  <p className="text-gray-700 leading-relaxed whitespace-pre-wrap text-sm md:text-base">
                    {description}
                  </p>
                </div>
              ) : null}
            </div>
          </div>
        </div>

        {/* RIGHT MAIN: Image Viewer (Theater Mode) */}
        <div className="w-full md:w-[65%] lg:w-[70%] bg-gray-950 relative flex flex-col shrink-0 h-[46dvh] md:h-full">
          <div className="flex-1 relative flex items-center justify-center p-4 md:p-8 overflow-hidden">
            <button type="button" aria-label="View image fullscreen" onClick={() => setIsFullscreen(true)}
              className="flex h-full w-full items-center justify-center rounded-lg hover:opacity-90">
              <PortfolioImage src={resolveMediaUrl(displayImages[currentIndex]?.image_url)} alt={project.title}
                className="max-h-full max-w-full object-contain" loading="lazy" />
            </button>
            
            {displayImages[currentIndex]?.room_category && (
               <div className="absolute top-6 left-6 bg-black/50 backdrop-blur-md text-white text-xs font-bold px-4 py-2 rounded-lg border border-white/10 tracking-wider uppercase">
                 {displayImages[currentIndex].room_category}
               </div>
            )}

            {displayImages.length > 1 && (
              <>
                <button
                  aria-label="Previous project image" onClick={prevImage}
                  className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 p-3 bg-black/40 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all z-20 shadow-lg border border-white/10"
                >
                  <ChevronLeft size={24} />
                </button>
                <button
                  aria-label="Next project image" onClick={nextImage}
                  className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 p-3 bg-black/40 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all z-20 shadow-lg border border-white/10"
                >
                  <ChevronRight size={24} />
                </button>
              </>
            )}
          </div>

          {displayImages.length > 1 && (
            <div className="h-16 lg:h-28 bg-gray-900 border-t border-white/10 p-4 flex items-center gap-3 overflow-x-auto no-scrollbar shrink-0">
              {displayImages.map((img, idx) => (
                <button
                  key={idx}
                  onClick={() => setCurrentIndex(idx)}
                  className={`relative h-full aspect-video rounded-lg overflow-hidden shrink-0 transition-all border-2 ${
                    currentIndex === idx ? "border-brand-accent opacity-100" : "border-transparent opacity-40 hover:opacity-100"
                  }`}
                >
                  <img src={resolveMediaUrl(img.image_url)} className="w-full h-full object-cover" alt={`Project image ${idx + 1}`} loading="lazy" />
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* FULLSCREEN LIGHTBOX OVERLAY */}
      {isFullscreen && (
        <ModalSurface aria-label="Fullscreen project image" onDismiss={() => setIsFullscreen(false)} className="fixed inset-0 z-[300] bg-black/95 backdrop-blur-sm flex items-center justify-center p-4 md:p-8 animate-in fade-in duration-300">
          <button 
            aria-label="Close fullscreen image" onClick={(e) => { e.stopPropagation(); setIsFullscreen(false); }}
            className="absolute top-6 right-6 z-50 p-3 bg-white/10 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all shadow-lg"
          >
            <X size={24}/>
          </button>
          
          {displayImages.length > 1 && (
            <>
              <button
                aria-label="Previous image" onClick={(e) => { e.stopPropagation(); prevImage(); }}
                className="absolute left-4 md:left-8 top-1/2 -translate-y-1/2 p-4 bg-white/10 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all z-50 shadow-lg"
              >
                <ChevronLeft size={28}/>
              </button>
              <button
                aria-label="Next image" onClick={(e) => { e.stopPropagation(); nextImage(); }}
                className="absolute right-4 md:right-8 top-1/2 -translate-y-1/2 p-4 bg-white/10 text-white hover:bg-white hover:text-gray-900 rounded-full backdrop-blur-md transition-all z-50 shadow-lg"
              >
                <ChevronRight size={28}/>
              </button>
            </>
          )}

          <PortfolioImage
            src={resolveMediaUrl(displayImages[currentIndex]?.image_url)}
            alt="Fullscreen View"
            className="max-w-full max-h-full object-contain animate-in zoom-in-95 duration-300"
            onClick={(e) => e.stopPropagation()}
          />
        </ModalSurface>
      )}
    </ModalSurface>
  );
};

// --- REVIEWS SECTION COMPONENT ---
const ReviewsSection = ({ designerId, currentUser, connectionStatus, onReviewSubmitted }) => {
  const [reviews, setReviews] = useState([]);
  const [newReview, setReview] = useState({ rating: 5, comment: "" });
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    const fetchReviews = async () => {
      const { data } = await supabase
        .from("reviews")
        .select("*")
        .eq("designer_id", designerId)
        .order("created_at", { ascending: false });
      setReviews(data || []);
    };
    fetchReviews();
  }, [designerId]);

  const handleSubmitReview = async (e) => {
    e.preventDefault();
    if (!currentUser) return toast.error("Please login to leave a review");
    if (connectionStatus !== "accepted")
      return toast.error("You must be a connected client to leave a review.");

    setSubmitting(true);
    try {
      const { error } = await supabase.from("reviews").insert({
        designer_id: designerId,
        client_id: currentUser.id,
        client_name: currentUser.user_metadata?.full_name || "Verified Client",
        rating: newReview.rating,
        comment: newReview.comment,
      });

      if (error) throw error;
      toast.success("Review submitted!");
      setReview({ rating: 5, comment: "" });
      const { data } = await supabase
        .from("reviews")
        .select("*")
        .eq("designer_id", designerId)
        .order("created_at", { ascending: false });
      setReviews(data || []);
      // ponytail: refresh parent's designer.rating_avg (BUG-008)
      if (onReviewSubmitted) onReviewSubmitted();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const canReview = currentUser && connectionStatus === "accepted";

  return (
    <div className="mt-4 pt-12 border-t border-gray-200">
      <h2 className="text-2xl font-bold text-gray-900 mb-8 flex items-center gap-2">
        <MessageSquare className="text-brand-accent" /> Client Reviews (
        {reviews.length})
      </h2>
      {canReview ? (
        <form
          onSubmit={handleSubmitReview}
          className="bg-white border border-gray-200 p-6 rounded-xl mb-10 shadow-lg animate-fade-in"
        >
          <h3 className="text-lg font-bold text-gray-900 mb-4">
            Share your experience
          </h3>
          <div className="mb-4">
            <div className="flex gap-2 mb-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  type="button"
                  key={star}
                  onClick={() => setReview({ ...newReview, rating: star })}
                  className={`${
                    newReview.rating >= star
                      ? "text-yellow-500"
                      : "text-gray-600"
                  } transition-colors hover:scale-110`}
                >
                  <StarIcon
                    fill={newReview.rating >= star ? "currentColor" : "none"}
                    size={28}
                  />
                </button>
              ))}
            </div>
          </div>
          <textarea
            placeholder="How was your experience working with this designer?"
            className="w-full bg-gray-50 border border-gray-200 rounded-lg p-3 text-gray-900 focus:border-brand-accent outline-none mb-4 min-h-25"
            value={newReview.comment}
            onChange={(e) =>
              setReview({ ...newReview, comment: e.target.value })
            }
            required
          ></textarea>
          <button
            disabled={submitting}
            className="px-6 py-2 bg-brand-accent text-gray-900 font-bold rounded-lg hover:bg-orange-600 transition-colors flex items-center gap-2 disabled:opacity-50"
          >
            {submitting ? (
              <Loader2 className="animate-spin" size={18} />
            ) : (
              <Send size={18} />
            )}{" "}
            Submit Review
          </button>
        </form>
      ) : (
        <div className="bg-white border border-gray-100 p-8 rounded-xl text-center mb-10 shadow-sm">
          <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
            <Lock className="text-gray-500" size={24} />
          </div>
          <h3 className="text-gray-900 font-bold mb-1">Reviews are restricted</h3>
          <p className="text-gray-500 text-sm">
            {!currentUser
              ? "Please login to view your connection status."
              : "Only clients who have successfully connected and worked with this designer can leave a review."}
          </p>
        </div>
      )}
      <div className="grid md:grid-cols-2 gap-4">
        {reviews.length === 0 ? (
          <div className="col-span-full border border-dashed border-gray-200 rounded-2xl p-10 text-center bg-gray-50/50">
            <div className="w-12 h-12 bg-gray-100 rounded-full flex items-center justify-center mx-auto mb-3">
              <MessageSquare className="text-gray-400" size={22} />
            </div>
            <h4 className="text-gray-900 font-bold mb-1">No reviews yet</h4>
            <p className="text-gray-500 text-sm">Complete a project to request feedback from your clients!</p>
          </div>
        ) : (
          reviews.map((rev) => (
            <div
              key={rev.id}
              className="bg-gray-50 border border-gray-100 p-5 rounded-xl"
            >
              <div className="flex justify-between items-start mb-2">
                <div>
                  <h4 className="font-bold text-gray-900 flex items-center gap-2">
                    {rev.client_name}{" "}
                    <CheckCircle
                      size={12}
                      className="text-green-500"
                      title="Verified Client"
                    />
                  </h4>
                  <p className="text-xs text-gray-500">
                    {new Date(rev.created_at).toLocaleDateString()}
                  </p>
                </div>
                <div className="flex text-yellow-500">
                  {[...Array(5)].map((_, i) => (
                    <StarIcon
                      key={i}
                      size={14}
                      fill={i < rev.rating ? "currentColor" : "none"}
                    />
                  ))}
                </div>
              </div>
              <p className="text-gray-600 text-sm">{rev.comment}</p>
            </div>
          ))
        )}
      </div>
    </div>
  );
};

// --- MAIN PROFILE PAGE ---
const DesignerProfile = () => {

  const { id } = useParams();
  const navigate = useNavigate();
  
  const [designer, setDesigner] = useState(null);
  const [projects, setProjects] = useState([]);
  const [loading, setLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [selectedProject, setSelectedProject] = useState(null);
  const [showLeadWizard, setShowLeadWizard] = useState(false);
  const [publishedVideo1Url, setPublishedVideo1Url] = useState(null);
  const [publishedVideo2Url, setPublishedVideo2Url] = useState(null);

  const viewLoggedRef = useRef(null);

  useEffect(() => {
    const numericId = Number(id);
    if (!id || isNaN(numericId) || viewLoggedRef.current === id) return;

    viewLoggedRef.current = id;
    supabase.rpc('increment_profile_view', { target_designer_id: numericId })
      .then(({ error }) => {
        if (error) console.error("Failed to increment profile view:", error);
      });
  }, [id]);

  // Unified state object
  const [connection, setConnection] = useState(null);
  const [clientProfile, setClientProfile] = useState(null);
  const [connectedContact, setConnectedContact] = useState(null);
  const [loadingContact, setLoadingContact] = useState(false);

  useEffect(() => {
    let active = true;
    const numericId = parseInt(id, 10);
    if (connection?.status === "accepted" && !isNaN(numericId)) {
      const fetchConnectedContact = async () => {
        setLoadingContact(true);
        try {
          const { data, error } = await supabase.rpc("get_connected_designer_contact", {
            p_designer_id: numericId,
          });
          if (error) throw error;
          if (active && data) {
            const contactObj = Array.isArray(data) ? data[0] : data;
            setConnectedContact(contactObj);
          }
        } catch (err) {
          console.error("Failed to fetch connected designer contact:", err);
        } finally {
          if (active) setLoadingContact(false);
        }
      };
      fetchConnectedContact();
    } else {
      setConnectedContact(null);
    }
    return () => {
      active = false;
    };
  }, [connection?.status, id]);

  useEffect(() => {
    let active = true;
    setPublishedVideo1Url(null);
    setPublishedVideo2Url(null);

    const fetchData = async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      setCurrentUser(user);

      const { data: designerData, error } = await supabase
        .from("designers")
        .select(`${PUBLIC_DESIGNER_PROFILE_COLUMNS}, video_link_1, video_link_2, video_link`)
        .eq("id", id)
        .single();
      if (error) {
        setLoading(false);
        return;
      }
      if (!isDesignerPubliclyEligible(designerData) && designerData.user_id !== user?.id) {
        setLoading(false);
        return;
      }
      setDesigner(designerData);

      if (designerData.videos_approved === true) {
        const link1 = (designerData.video_link_1 || designerData.video_link || "").trim();
        const link2 = (designerData.video_link_2 || "").trim();

        let embed1 = link1 ? getYouTubeEmbedUrl(link1) : null;
        const embed2 = link2 ? getYouTubeEmbedUrl(link2) : null;

        if (!embed1) {
          const { embedUrl: rpcEmbed } = await loadPublicDesignerVideo(
            supabase,
            designerData.id
          );
          if (rpcEmbed) embed1 = rpcEmbed;
        }

        if (active) {
          setPublishedVideo1Url(embed1);
          setPublishedVideo2Url(embed2);
        }
      } else {
        if (active) {
          setPublishedVideo1Url(null);
          setPublishedVideo2Url(null);
        }
      }

      const { data: projectsData } = await supabase
        .from("designer_projects")
        .select(`*, project_images(image_url, is_cover, room_category)`)
        .eq("designer_id", id)
        .order("created_at", { ascending: false });
      setProjects(projectsData || []);

      if (user) {
        // Fetch client profile details from users table
        const { data: prof } = await supabase
          .from("users")
          .select("*")
          .eq("id", user.id)
          .maybeSingle();
        setClientProfile(prof);

        // Fetch the whole row, order by updated_at so if multiple exist, grab latest
        const { data: conn } = await supabase
          .from("connections")
          .select("*")
          .eq("client_id", user.id)
          .eq("designer_id", id)
          .order('updated_at', { ascending: false }) 
          .limit(1) 
          .maybeSingle();

        if (conn) {
          setConnection(conn);
        } else {
          setConnection(null); 
        }
      }
      setLoading(false);
    };
    fetchData();
    return () => {
      active = false;
    };
  }, [id]);

  // Handle Connect to Nuke old row and create new Request
  const handleConnect = async (leadDetails) => {
    if (!currentUser) {
      navigate("/login");
      return;
    }
    setIsSending(true);

    const formattedMessage = `Project Scope: ${leadDetails.scope}\nPreferred Style: ${leadDetails.style}\nBudget Range: ${leadDetails.budget}\nTimeline: ${leadDetails.timeline}\n\nClient Message:\n${leadDetails.message || "No additional message provided."}`;

    try {
      // Option B: Atomic submit or reopen inquiry
      const result = await submitOrReopenInquiry(supabase, {
        designerId: id,
        clientName: clientProfile?.full_name || currentUser.user_metadata?.full_name || "Homeowner",
        clientEmail: currentUser.email,
        clientPhone: clientProfile?.phone || "Not provided",
        message: formattedMessage,
      });

      setConnection(result.data || { id: result.connection_id, status: result.status });
      setShowLeadWizard(false);
      toast.success(result.action === "reopened" ? "Connection request reopened!" : "New connection request sent!");
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSending(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4 text-center">
        <Loader2 className="animate-spin text-brand-accent mb-2" size={48} />
        <p className="text-sm font-semibold text-gray-500">Loading profile...</p>
      </div>
    );
  }

  if (!designer) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center p-4 text-center">
        <div className="w-16 h-16 bg-red-50 text-red-500 rounded-2xl flex items-center justify-center mb-4 shadow-sm">
          <XCircle size={32} />
        </div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Designer Not Found</h1>
        <p className="text-gray-500 text-sm max-w-md mb-6 leading-relaxed">
          The designer profile you are looking for does not exist or may have been removed.
        </p>
        <button
          onClick={() => navigate("/designers")}
          className="px-6 py-3 bg-gray-900 hover:bg-black text-white font-bold rounded-xl shadow-md transition-all cursor-pointer"
        >
          Back to Designers
        </button>
      </div>
    );
  }

  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: { staggerChildren: 0.1 },
    },
  };

  const itemVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: { opacity: 1, y: 0, transition: { duration: 0.5, ease: "easeOut" } },
  };

  const firmName = designer.firm_name || designer.name;
  const dynamicDescription = `${firmName} offers premium architecture, interior, exterior, and commercial design services in ${designer.city || 'India'}.`;
  const schema = {
    "@context": "https://schema.org",
    "@type": "HomeAndConstructionBusiness",
    name: firmName,
    image: resolveMediaUrl(designer.profile_image || designer.logo_url),
    address: {
      "@type": "PostalAddress",
      addressLocality: designer.city,
      addressCountry: "IN",
    },
  };

  return (
    <motion.div 
      initial="hidden" 
      animate="visible" 
      variants={containerVariants}
      className="min-h-screen bg-gray-50 px-4 py-4 md:px-8 md:py-6 pb-24 md:pb-6 overflow-hidden"
    >
      <SEO 
        title={`${firmName} | Top Designer in ${designer.city || 'India'}`} 
        description={dynamicDescription} 
        canonical={`https://vishwakarmans.com/designer/${designer.slug || designer.id}`}
        schema={schema} 
      />
      {/* HEADER */}
      <motion.div variants={itemVariants} className="relative bg-white border-b border-gray-100 pb-6 pt-2 px-4 sm:px-6 shadow-sm rounded-3xl">
        <div className="max-w-6xl mx-auto">
          <button
            onClick={() => navigate(-1)}
            className="text-gray-500 hover:text-gray-900 flex items-center gap-2 mb-6 transition-colors group text-sm font-medium"
          >
            <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" /> Back
          </button>
          <div className="flex flex-col md:flex-row items-center md:items-start text-center md:text-left gap-6">
            <motion.div 
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.95 }}
              className="w-24 h-24 md:w-32 md:h-32 bg-gray-50 rounded-3xl border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center text-3xl font-bold text-brand-accent shadow-xl mx-auto md:mx-0"
            >
              {resolveMediaUrl(designer?.logo_url) ? (
                <img
                  src={resolveMediaUrl(designer.logo_url)}
                  alt={designer.name}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              ) : (
                designer.name.charAt(0)
              )}
            </motion.div>
            <div className="flex-1 w-full">
              <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-4">
                <div className="flex flex-col items-center md:items-start">
                  <h1 className="text-2xl md:text-4xl font-bold text-gray-900 flex flex-wrap items-center justify-center md:justify-start gap-3">
                    {designer.name}
                    {designer.is_verified && (
                      <CheckCircle role="img" aria-label="Verified designer" size={28} className="text-brand-accent" />
                    )}
                    {designer.featured_status === "featured" && (
                      <span className="text-xs bg-green-500/20 text-green-800 border border-green-500/50 px-3 py-1 rounded-full font-bold uppercase tracking-wider">
                        Featured
                      </span>
                    )}
                  </h1>
                  <div className="flex flex-wrap justify-center md:justify-start items-center gap-3 mt-3 text-gray-500">
                    <span className="flex items-center gap-1.5 text-sm font-semibold text-gray-700 bg-gray-100 px-3 py-1 rounded-full">
                      <MapPin size={15} className="text-brand-accent" /> {designer.city}
                    </span>
                    <span
                      className={`text-xs uppercase font-bold px-3 py-1 rounded-full border flex items-center gap-1.5 ${
                        designer.designer_type === "commercial"
                          ? "bg-blue-50 text-blue-700 border-blue-200"
                          : designer.designer_type === "both"
                          ? "bg-purple-50 text-purple-700 border-purple-200"
                          : "bg-brand-accent/10 text-orange-700 border-brand-accent/20"
                      }`}
                    >
                      {designer.designer_type === "commercial" ? (
                        <Briefcase size={12} />
                      ) : designer.designer_type === "both" ? (
                        <Layout size={12} />
                      ) : (
                        <Home size={12} />
                      )}{" "}
                      {designer.designer_type === "commercial"
                        ? "Commercial Designer"
                        : designer.designer_type === "both"
                        ? "Interior & Commercial"
                        : "Interior Designer"}
                    </span>
                  </div>

                 
                  
                </div>
                <div className="w-full md:w-auto mt-4 md:mt-0">
                  {connection?.status && ["pending", "on_hold", "hold", "accepted", "active"].includes(connection.status) ? (
                    <button
                      onClick={() => navigate("/connect")}
                      className="w-full md:w-auto px-6 py-3 bg-brand-accent/10 hover:bg-brand-accent/20 text-orange-800 border border-brand-accent/30 rounded-xl font-bold flex items-center justify-center gap-2 transition-colors min-h-[48px]"
                    >
                      <CheckCircle size={18} /> Go to Connections
                    </button>
                  ) : (
                    <button
                      onClick={() => {
                        if (!currentUser) return navigate("/login");
                        if (!clientProfile?.profile_completed || !clientProfile?.phone) return navigate("/complete-profile");
                        setShowLeadWizard(true);
                      }}
                      disabled={isSending}
                      className="w-full md:w-auto px-8 py-3 bg-brand-accent hover:bg-orange-600 text-gray-900 font-bold rounded-xl shadow-lg transition-all flex items-center justify-center gap-2 min-h-[48px]"
                    >
                      {isSending ? (
                        <Loader2 className="animate-spin" />
                      ) : (
                        "Connect Now"
                      )}
                    </button>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3 sm:gap-8 mt-4 border-t border-gray-200 pt-4">
                <div>
                  <p className="text-xs text-gray-500 uppercase font-bold mb-1">
                    Experience
                  </p>
                  <p className="text-lg md:text-xl text-gray-900 font-bold flex items-center gap-2">
                    <Clock size={18} className="text-brand-accent" />{" "}
                    {designer.experience_years
                      ? `${designer.experience_years}+ Years`
                      : "Fresher"}
                  </p>
                </div>
                <div className="hidden sm:block w-px h-8 bg-gray-200"></div>
                <div>
                  <p className="text-xs text-gray-500 uppercase font-bold mb-1">
                    Rating
                  </p>
                  <div className="flex items-center gap-2 text-lg md:text-xl text-gray-900 font-bold">
                    <Star
                      size={18}
                      className="text-yellow-500"
                      fill="currentColor"
                    />{" "}
                    {designer.rating_avg > 0
                      ? designer.rating_avg.toFixed(1)
                      : "New"}
                  </div>
                </div>
                <div className="hidden sm:block w-px h-8 bg-gray-200"></div>
                <div>
                  <p className="text-xs text-gray-500 uppercase font-bold mb-1">
                    Portfolio
                  </p>
                  <p className="text-lg md:text-xl text-gray-900 font-bold flex items-center gap-2">
                    <FolderGit2 size={18} className="text-brand-accent" />{" "}
                    {designer.projects_completed} Projects
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </motion.div>

      {/* CONTENT GRID */}
      <div className="max-w-6xl mx-auto px-4 mt-6 grid grid-cols-1 lg:grid-cols-3 gap-12">
        <div className="lg:col-span-2 space-y-12">
          <motion.div variants={itemVariants}>
            <h2 className="text-2xl font-bold text-gray-900 mb-6">
              Featured Projects
            </h2>
            {projects.length === 0 ? (
              <div className="bg-white border border-gray-100 rounded-3xl p-12 text-center text-gray-500 shadow-sm">
                No projects uploaded yet.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {projects.map((proj) => (
                  <PublicProjectCard
                    key={proj.id}
                    project={proj}
                    onClick={setSelectedProject}
                  />
                ))}
              </div>
            )}
          </motion.div>

          {designer.about_text && (
            <motion.div variants={itemVariants}>
              <h2 className="text-2xl font-bold text-gray-900 mb-4">
                About the Firm
              </h2>
              <div className="prose prose-invert max-w-none text-gray-600 leading-loose whitespace-pre-wrap text-lg">
                {designer.about_text}
              </div>
            </motion.div>
          )}

          {designer.style_tags && designer.style_tags.length > 0 && (
            <motion.div variants={itemVariants}>
              <h2 className="text-2xl font-bold text-gray-900 mb-4 flex items-center gap-2">
                <Layout size={24} className="text-brand-accent" /> Specialist In
              </h2>
              <div className="bg-white border border-gray-100 rounded-3xl p-6 shadow-sm hover:shadow-md transition-shadow">
                <div className="flex flex-wrap gap-3">
                  {designer.style_tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-4 py-2 bg-gray-50 border border-gray-200 rounded-lg text-gray-600 font-medium flex items-center gap-2"
                    >
                      <CheckCircle size={14} className="text-brand-accent" />{" "}
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </motion.div>
          )}

          {/* --- VIDEO SECTION --- */}
          {designer?.videos_approved && (publishedVideo1Url || publishedVideo2Url) && (
            <motion.div variants={itemVariants} className="bg-white border border-gray-100 rounded-3xl p-4 sm:p-8 shadow-sm hover:shadow-md transition-shadow">
              <h2 className="text-2xl font-bold text-gray-900 mb-6 flex items-center gap-2">
                <Play size={24} className="text-brand-accent" /> Video Showcase
              </h2>
              <div className={`grid grid-cols-1 ${publishedVideo1Url && publishedVideo2Url ? "md:grid-cols-2" : "max-w-3xl"} gap-6`}>
                {publishedVideo1Url && <YouTubePreview embedUrl={publishedVideo1Url} title="Designer video showcase 1" />}
                {publishedVideo2Url && <YouTubePreview embedUrl={publishedVideo2Url} title="Designer video showcase 2" />}
              </div>
            </motion.div>
          )}

          <motion.div variants={itemVariants}>
            <ReviewsSection
              designerId={id}
              currentUser={currentUser}
              connectionStatus={connection?.status}
              onReviewSubmitted={async () => {
                const { data } = await supabase
                  .from("designers")
                  .select(PUBLIC_DESIGNER_PROFILE_COLUMNS)
                  .eq("id", id)
                  .single();
                if (data) setDesigner(data);
              }}
            />
          </motion.div>
        </div>

        {/* CONTACT BOX */}
        <motion.div variants={itemVariants} className="lg:col-span-1">
          <div className="sticky top-24 bg-white border border-gray-200/90 rounded-3xl p-6 sm:p-8 shadow-xl">
            <h3 className="text-2xl font-bold text-gray-900 mb-2">Interested?</h3>
            <p className="text-gray-500 text-sm mb-6">
              Connect with {designer.name} to start your project.
            </p>
            
            {connection?.status && ["pending", "on_hold", "hold", "accepted", "active"].includes(connection.status) ? (
              <div className="space-y-4">
                <div className="p-4 bg-orange-50/70 border border-orange-100 rounded-xl">
                  <div className="flex items-center gap-2 text-brand-accent font-bold text-sm mb-1">
                    <CheckCircle size={16} /> Active Request
                  </div>
                  <p className="text-xs text-gray-600">
                    You already have an existing connection inquiry ({connection.status}) with {designer.name}.
                  </p>
                </div>
                <button
                  onClick={() => navigate("/connect")}
                  className="w-full py-3.5 bg-brand-accent hover:bg-orange-600 text-gray-900 rounded-xl font-bold flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer"
                >
                  <ArrowRight size={16} /> Go to Connections
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="p-4 bg-gray-50 border border-gray-200 rounded-xl">
                  <div className="flex items-start gap-2.5">
                    <Lock size={16} className="text-gray-400 mt-0.5 shrink-0" />
                    <p className="text-xs text-gray-500 leading-relaxed">
                      Contact details will be revealed once the designer accepts your connection request.
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => currentUser ? setShowLeadWizard(true) : navigate("/login")}
                  disabled={isSending}
                  className="w-full py-4 rounded-xl font-bold flex items-center justify-center gap-2 bg-brand-accent hover:bg-orange-600 text-gray-900 shadow-lg transition-all"
                >
                  {isSending ? (
                    <Loader2 className="animate-spin" />
                  ) : (
                    "Send Connection Request"
                  )}
                </button>
              </div>
            )}
          </div>
        </motion.div>
      </div>

      {/* MOBILE STICKY ACTION BAR */}
      <div className="md:hidden fixed bottom-0 left-0 right-0 p-3 bg-white/95 backdrop-blur-md border-t border-gray-200 z-40 shadow-2xl">
        {connection?.status && ["pending", "on_hold", "hold", "accepted", "active"].includes(connection.status) ? (
          <button onClick={() => navigate("/connect")} className="w-full py-3 bg-brand-accent text-gray-900 rounded-xl font-bold flex items-center justify-center gap-2 min-h-[48px]">
            <CheckCircle size={18} /> Go to Connections
          </button>
        ) : (
          <button
            onClick={() => {
              if (!currentUser) return navigate("/login");
              if (!clientProfile?.profile_completed || !clientProfile?.phone) return navigate("/complete-profile");
              setShowLeadWizard(true);
            }}
            disabled={isSending}
            className="w-full py-3 rounded-xl font-bold flex items-center justify-center gap-2 min-h-[48px] bg-brand-accent text-gray-900 shadow-lg"
          >
            {isSending ? <Loader2 className="animate-spin" /> : "Connect Now"}
          </button>
        )}
      </div>

      {/* FULL SCREEN PROJECT MODAL */}
      {selectedProject && (
        <ProjectDetailModal 
          project={selectedProject} 
          onClose={() => setSelectedProject(null)} 
        />
      )}

      <LeadWizardModal
        isOpen={showLeadWizard}
        onClose={() => setShowLeadWizard(false)}
        onSubmit={handleConnect}
        isSubmitting={isSending}
        designerName={designer.name}
      />
    </motion.div>
  );
};

export default DesignerProfile;
