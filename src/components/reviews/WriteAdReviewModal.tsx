'use client';

import { useState, useEffect, useRef } from 'react';
import { Star, X, Loader2 } from 'lucide-react';
import { getAuthToken } from '@/lib/cookies';
import { useAuthStore } from '@/lib/store';
import { getReviewDisplayName } from '@/lib/reviewerName';
import toast from 'react-hot-toast';

// Use same-origin proxy to avoid CORS/env mismatch issues.
const API_URL = '/api-backend';

interface WriteAdReviewModalProps {
  adId: number;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

export default function WriteAdReviewModal({ adId, isOpen, onClose, onSuccess }: WriteAdReviewModalProps) {
  const [rating, setRating] = useState(0);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [error, setError] = useState('');
  const [hasExistingReview, setHasExistingReview] = useState(false);
  const { user } = useAuthStore();

  useEffect(() => {
    if (isOpen) {
      setRating(0);
      setHoverRating(0);
      setComment('');
      setError('');
      setHasExistingReview(false);

      const checkExistingReview = async () => {
        try {
          if (!user?.id) return;

          const token = getAuthToken();
          const headers: Record<string, string> = { 'Accept': 'application/json' };
          if (token) headers['Authorization'] = `Bearer ${token}`;

          const response = await fetch(`${API_URL}/reviews/my-reviews?user_id=${user.id}`, { headers });
          
          if (response.ok) {
            const data = await response.json();
            const myReviews = data.data || [];
            const existingReview = myReviews.find((r: any) => r.ad_id === adId);
            
            if (existingReview) {
              setHasExistingReview(true);
              setRating(existingReview.rating);
              setComment(existingReview.comment || '');
            }
          }
        } catch (err) {
          console.log('Error checking existing review:', err);
        }
      };

      checkExistingReview();
    }
  }, [isOpen, adId]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    if (rating === 0) {
      setError('Please select a rating');
      return;
    }

    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    setError('');

    try {
      if (!user?.id) {
        toast.error('Please login to write a review');
        onClose();
        return;
      }

      let data: any = {};

      const displayName = getReviewDisplayName(user);
      const userName = displayName === 'Anonymous User' ? undefined : displayName;

      try {
        const token = getAuthToken();
        const headers: Record<string, string> = {
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        };
        if (token) {
          headers['Authorization'] = `Bearer ${token}`;
        }

        const response = await fetch(`${API_URL}/ads/${adId}/reviews`, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            user_id: user.id,
            user_name: userName,
            ad_id: adId,
            rating,
            comment: comment.trim() || null,
          }),
        });

        try {
          data = await response.json();
        } catch {
          data = {};
        }

        if (!response.ok) {
          if (response.status === 403) {
            toast.error("You can't review your own ad");
          } else if (response.status === 409) {
            setError('You have already reviewed this listing');
            setHasExistingReview(true);
          } else if (response.status === 401) {
            document.cookie = 'token=;expires=Thu, 01 Jan 1970 00:00:00 GMT;path=/';
            localStorage.removeItem('user-auth-storage');
            localStorage.removeItem('authToken');
            toast.error('Session expired. Please login again.', { duration: 4000 });
            onClose();
            setTimeout(() => window.location.reload(), 500);
          } else if (response.status === 422) {
            setError(data.message || 'Please check your input and try again.');
          } else if (response.status === 404) {
            setError('Ad not found. It may have been removed.');
          } else if (response.status >= 500) {
            setError(data.error || data.message || 'Server error. Please try again later.');
          } else {
            setError(data.error || data.message || 'Failed to submit review');
          }
          return;
        }
      } catch (networkErr: any) {
        setError(networkErr.message || 'Network error. Please check your connection.');
        return;
      }

      toast.success(hasExistingReview ? 'Review updated successfully!' : 'Review submitted successfully!');
      onSuccess();
      onClose();
    } finally {
      setIsSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const getRatingLabel = (rating: number) => {
    const labels = ['', 'Poor', 'Fair', 'Good', 'Very Good', 'Excellent'];
    return labels[rating] || 'Select rating';
  };

  if (!isOpen) return null;

  if (!isOpen) return null;

  const handleBackdropClick = (e: React.MouseEvent) => {
    if (e.target === e.currentTarget) {
      onClose();
    }
  };

  return ( 
    <div 
      className="fixed inset-0 bg-black/50 flex items-center justify-center z-[99999] p-4 pointer-events-auto"
      onClick={handleBackdropClick}
    >
      <div className="bg-white rounded-2xl max-w-md w-full p-6 max-h-[90vh] overflow-y-auto pointer-events-auto">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-xl font-bold text-dark">
            {hasExistingReview ? 'Update Your Review' : 'Write a Review'}
          </h3>
          <button
            onClick={onClose}
            className="p-2 hover:bg-gray-100 rounded-full transition-colors"
          >
            <X className="w-5 h-5 text-gray-500" />
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Your Rating <span className="text-red-500">*</span>
            </label>
            <div className="flex items-center gap-2">
              {[1, 2, 3, 4, 5].map((star) => (
                <button
                  key={star}
                  type="button"
                  onClick={() => setRating(star)}
                  onMouseEnter={() => setHoverRating(star)}
                  onMouseLeave={() => setHoverRating(0)}
                  className="p-1 transition-transform hover:scale-110"
                >
                  <Star
                    className={`w-10 h-10 ${
                      star <= (hoverRating || rating)
                        ? 'fill-rating-star text-rating-star'
                        : 'fill-gray-200 text-gray-200'
                    }`}
                  />
                </button>
              ))}
              <span className="ml-2 text-sm font-medium text-gray-700">
                {getRatingLabel(hoverRating || rating)}
              </span>
            </div>
          </div>

          <div className="mb-6">
            <label className="block text-sm font-medium text-gray-700 mb-2">
              Your Review {hasExistingReview && <span className="text-gray-400">(optional to update)</span>}
            </label>
            <textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Share your experience with this item. Was it as described? Would you recommend it to others? Your feedback helps other buyers make informed decisions."
              className="w-full px-4 py-3 border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-primary-500 focus:border-transparent resize-none"
              rows={5}
              maxLength={1000}
            />
            <p className="text-xs text-gray-400 mt-1">{comment.length}/1000 characters</p>
          </div>

          {error && (
            <div className="mb-4 p-3 bg-red-50 text-red-600 rounded-lg text-sm">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 font-medium rounded-lg border border-gray-300 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || rating === 0 || hasExistingReview}
              className="px-6 py-2 bg-primary-600 text-white rounded-lg font-medium hover:bg-primary-700 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
              title={hasExistingReview ? 'You already reviewed this listing' : ''}
            >
              {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
              {isSubmitting ? 'Submitting...' : hasExistingReview ? 'Already Reviewed' : 'Submit Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
