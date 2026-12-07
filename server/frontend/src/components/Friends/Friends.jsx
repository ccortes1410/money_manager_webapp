import React, { useState, useEffect } from 'react';
import { apiFetch } from '../../utils/csrf';
import { useToast } from '../Toast/ToastContext';
import ConfirmDialog from '../ConfirmDialog/ConfirmDialog';
import { SkeletonCards } from '../Skeleton/Skeleton';
import FriendCard from './FriendCard';
import FriendRequestCard from './FriendRequestCard';
import AddFriendModal from './AddFriendModal';
import './Friends.css';

const Friends = () => {
    const [ friends, setFriends ] = useState([]);
    const [ receivedRequests, setReceivedRequests ] = useState([]);
    const [ sentRequests, setSentRequests ] = useState([]);
    const [ loading, setLoading ] = useState(true);
    const [ showAddModal, setShowAddModal ] = useState(false);
    const [ activeTab, setActiveTab ] = useState("friends");
    const [ searchQuery, setSearchQuery ] = useState("");
    const [ confirmAction, setConfirmAction ] = useState(null);

    const toast = useToast();
    const baseUrl = "/djangoapp";

    const fetchFriendData = async () => {
        setLoading(true);
        try { 
            const friendsRes = await apiFetch(`${baseUrl}/friends`);
            const friendsData = await friendsRes.json();

            if (friendsData.friends) {
                setFriends(friendsData.friends);
            }
            
            // Fetch pending requests
            const requestsRes = await apiFetch(`${baseUrl}/friends/requests`);
            const requestsData = await requestsRes.json();

            if (requestsData.received_requests) {
                setReceivedRequests(requestsData.received_requests);
            }
            if (requestsData.sent_requests) {
                setSentRequests(requestsData.sent_requests);
            }
        } catch (error) {
            console.error('Error fetching friend data:', error);
        } finally {
            setLoading(false);
        }
    };

    const handleAcceptRequest = async (friendshipId) => {
        try {
            const res = await apiFetch(`${baseUrl}/friends/requests/${friendshipId}/respond`, {
                method: 'POST',
                body: JSON.stringify({ action: 'accept' }),
            });

            const data = await res.json();

            if (res.ok) {
                fetchFriendData();
                toast.success("Friend request accepted");
            } else {
                toast.error(data.error || 'Failed to accept request');
            }
        } catch (error) {
            console.error("Error accepting request:", error);
            toast.error("Something went wrong");
        }
    };

    const handleDeclineRequest = async (friendshipId) => {
        try {
            const res = await apiFetch(`${baseUrl}/friends/requests/${friendshipId}/respond`, {
                method: 'POST',
                body: JSON.stringify({ action: 'decline' }),
            });

            const data = await res.json();

            if (res.ok) {
                fetchFriendData();
                toast.info("Friend request declined");
            } else {
                toast.error(data.error || "Failed to decline request");
            }
        } catch (error) {
            console.error("Error declining request:", error);
            toast.error("Something went wrong");
        }
    };

    const handleCancelRequest = (friendshipId) => {
        setConfirmAction({
            title: "Cancel Friend Request",
            message: "Are you sure you want to cancel this sent friend request?",
            confirmText: "Cancel Request",
            onConfirm: async () => {
                setConfirmAction(null);
                try {
                    const res = await apiFetch(`${baseUrl}/friends/requests/${friendshipId}/cancel`, {
                        method: 'DELETE',
                    });

                    const data = await res.json();

                    if (res.ok) {
                        fetchFriendData();
                        toast.info("Friend request cancelled");
                    } else {
                        toast.error(data.error || "Failed to cancel request");
                    }
                } catch (error) {
                    console.error("Error cancelling request:", error);
                    toast.error("Something went wrong");
                }
            },
        });
    };

    const handleRemoveFriend = (friendId, friendUsername) => {
        setConfirmAction({
            title: "Remove Friend",
            message: `Remove ${friendUsername} from your friends list?`,
            confirmText: "Remove",
            onConfirm: async () => {
                setConfirmAction(null);
                try {
                    const res = await apiFetch(`${baseUrl}/friends/${friendId}/remove`, {
                        method: 'DELETE',
                    });

                    const data = await res.json();

                    if (res.ok) {
                        fetchFriendData();
                        toast.info(`Removed ${friendUsername}`);
                    } else {
                        toast.error(data.error || "Failed to remove friend");
                    }
                } catch (error) {
                    console.error("Error removing friend:", error);
                    toast.error("Something went wrong");
                }
            },
        });
    };

    const handleSendRequest = async (userId) => {
        try {
            const res = await apiFetch(`${baseUrl}/friends/request`, {
                method: 'POST',
                body: JSON.stringify({ user_id: userId }),
            });

            const data = await res.json();

            if (res.ok) {
                fetchFriendData();
                return { success: true, message: data.message };
            } else {
                return { success: false, message: data.error || data.message || "Failed to send request" };
            }
        } catch (error) {
            console.error("Error sending request:", error);
            return { success: false, message: "An error occurred" };
        }
    };

    const filteredFriends = friends.filter((friend) => {
        if (!searchQuery) return true;
        const query = searchQuery.toLowerCase();
        return (
            friend.username.toLowerCase().includes(query) ||
            friend.email?.toLowerCase().includes(query) ||
            friend.first_name?.toLowerCase().includes(query) ||
            friend.last_name?.toLowerCase().includes(query) 
        );
    });

    useEffect(() => {
        fetchFriendData();
    }, []);

    const totalPendingCount = receivedRequests.length;

    return (
        <div className="friends-page">
            {/* Header */}
            <div className="friends-header">
                <div className="friends-header-left">
                    <h1>Friends</h1>
                    {totalPendingCount > 0 && (
                        <span className="pending-badge">{totalPendingCount} pending</span>
                    )}
                </div>
                <button
                    className="add-friend-btn"
                    onClick={() => setShowAddModal(true)}
                >
                    + Add Friend
                </button>
            </div>

            {/* Stats Cards */}
            <div className="friends-stats">
                <div className="stat-card">
                    <span className="stat-icon">👥</span>
                    <div className="stat-info">
                        <span className="stat-value">{friends.length}</span>
                        <span className="stat-label">Friends</span>
                    </div>
                </div>
                <div className="stat-card">
                    <span className="stat-icon">📥</span>
                    <div className="stat-info">
                        <span className="stat-value">{receivedRequests.length}</span>
                        <span className="stat-label">Received Requests</span>
                    </div>
                </div>
                <div className="stat-card">
                    <span className="stat-icon">📥</span>
                    <div className="stat-info">
                        <span className="stat-value">0</span>
                        <span className="stat-label">Shared Budgets</span>
                    </div>
                </div>
            </div>

            {/* Tabs */}
            <div className="friends-tabs">
                <button
                    className={`tab-btn ${activeTab === "friends" ? "active" : ""}`}
                    onClick={() => setActiveTab("friends")}
                >
                    Friends
                    <span className="tab-count">{friends.length}</span>
                </button>
                <button
                    className={`tab-btn ${activeTab === "received" ? "active" : ""}`}
                    onClick={() => setActiveTab("received")}
                >
                    Received
                    {receivedRequests.length > 0 && (
                        <span className="tab-count alert">{receivedRequests.length}</span>
                    )}
                </button>
                <button
                    className={`tab-btn ${activeTab === "sent" ? "active" : ""}`}
                    onClick={() => setActiveTab("sent")}
                >
                    Sent
                    {sentRequests.length > 0 && (
                        <span className="tab-count">{sentRequests.length}</span>
                    )}
                </button>
            </div>

            {/* Content */}
            <div className="friends-content">
                {/* Friends Tab */}
                {activeTab === "friends" && (
                    <>
                        {/* Search Bar */}
                        <div className="friends-search">
                            <span className="search-icon">🔍</span>
                            <input
                                id="search"
                                type="text"
                                placeholder="Search friends..."
                                value={searchQuery}
                                onChange={(e) => setSearchQuery(e.target.value)}
                            />
                            {searchQuery && (
                                <button
                                    className="clear-search"
                                    onClick={() => setSearchQuery("")}
                                >
                                    ✕
                                </button>
                            )}
                        </div>

                        {/* Friends Grid */}
                        {loading ? (
                            <SkeletonCards count={3} />
                        ) : filteredFriends.length === 0 ? (
                            <div className="empty-state">
                                {searchQuery ? (
                                    <>
                                        <span className="empty-icon">🔍</span>
                                        <h3>No friends found</h3>
                                        <p>No friends match "{searchQuery}"</p>
                                    </>
                                ) : (
                                    <>
                                        <span className="empty-icon">👥</span>
                                        <h3>No friends yet</h3>
                                        <p>Add friends to share budgets and track expenses together!</p>
                                        <button
                                            className="add-friend-btn"
                                            onClick={() => setShowAddModal(true)}
                                        >
                                            + Add Your First Friend
                                        </button>
                                    </>
                                )}
                            </div>
                        ): (
                            <div className="friends-grid">
                                {filteredFriends.map((friend) => (
                                    <FriendCard
                                        key={friend.id}
                                        friend={friend}
                                        onRemove={() => handleRemoveFriend(friend.id, friend.username)}
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}

                {/* Received Requests Tab */}
                {activeTab === "received" && (
                    <>
                        {loading ? (
                            <SkeletonCards count={2} />
                        ) : receivedRequests.length === 0 ? (
                            <div className="empty-state">
                                <span className="empty-icon">📥</span>
                                <h3>No pending requests</h3>
                                <p>You don't have any pending friend requests.</p>
                            </div>
                        ) : (
                            <div className="requests-list">
                                {receivedRequests.map((request) => (
                                    <FriendRequestCard
                                        key={request.id}
                                        request={request}
                                        type="received"
                                        onAccept={() => handleAcceptRequest(request.id)}
                                        onDecline={() => handleDeclineRequest(request.id)}
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}

                {/* Sent Requests Tab */}
                {activeTab === "sent" && (
                    <>
                        {loading ? (
                            <SkeletonCards count={2} />
                        ) : sentRequests.length === 0 ? (
                            <div className="empty-state">
                                <span className="empty-icon">📤</span>
                                <h3>No sent requests</h3>
                                <p>You haven't sent any friend requests.</p>
                                <button
                                    className="add-friend-btn"
                                    onClick={() => setShowAddModal(true)}
                                >
                                    + Add Friend
                                </button>
                            </div>
                        ) : (
                            <div className="requests-list">
                                {sentRequests.map((request) => (
                                    <FriendRequestCard
                                        key={request.id}
                                        request={request}
                                        type="sent"
                                        onCancel={() => handleCancelRequest(request.id)}
                                    />
                                ))}
                            </div>
                        )}
                    </>
                )}
            </div>

            {/* Add Friend Modal */}
            {showAddModal && (
                <AddFriendModal
                    onClose={() => setShowAddModal(false)}
                    onSendRequest={handleSendRequest}
                />
            )}

            {confirmAction && (
                <ConfirmDialog
                    title={confirmAction.title}
                    message={confirmAction.message}
                    confirmText={confirmAction.confirmText}
                    onConfirm={confirmAction.onConfirm}
                    onCancel={() => setConfirmAction(null)}
                    danger
                />
            )}
        </div>
    );
};

export default Friends;