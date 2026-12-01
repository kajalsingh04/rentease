import { useState } from 'react';
import api, { getError } from '../api/axios';

// Customer: shows the dispute of a damage charge, or a button to start one
export default function DamageDispute({ rental, onChanged }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const dispute = rental.dispute?.status ? rental.dispute : null;
  const canDispute =
    rental.status === 'returned' && rental.damageCharge > 0 && !dispute && rental.paymentStatus !== 'refunded';

  if (!dispute && !canDispute) return null;

  const send = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api.post(`/rentals/${rental._id}/dispute`, { reason });
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(getError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 text-sm">
      {dispute?.status === 'open' && (
        <p className="bg-yellow-50 border border-yellow-200 text-yellow-800 rounded-lg p-3">
          You sent a dispute: {dispute.reason}. The admin will decide soon.
        </p>
      )}
      {dispute?.status === 'resolved' && (
        <p className="bg-green-50 border border-green-200 text-green-800 rounded-lg p-3">
          Your dispute is closed. Decision of the admin: {dispute.resolution}
        </p>
      )}

      {canDispute && !open && (
        <button onClick={() => setOpen(true)} className="text-sm border border-gray-300 px-3 py-1.5 rounded-lg">
          Dispute damage charge
        </button>
      )}

      {canDispute && open && (
        <form onSubmit={send} className="space-y-2">
          <textarea
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Why is the damage charge not fair? (at least 10 letters)"
            required
            minLength={10}
            maxLength={500}
            rows={3}
            className="w-full border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white"
          />
          {error && <p className="text-red-600">{error}</p>}
          <div className="flex gap-2">
            <button disabled={busy} className="btn btn-sm">
              Send dispute
            </button>
            <button type="button" onClick={() => setOpen(false)} className="text-sm border border-gray-300 px-3 py-1.5 rounded-lg">
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}