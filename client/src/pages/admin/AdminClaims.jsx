import { useEffect, useState } from 'react';
import api, { getError } from '../../api/axios';
import { formatDate, rupees } from '../../utils/format';

function ClaimCard({ rental, onChanged }) {
  const [editing, setEditing] = useState(false);
  const [charge, setCharge] = useState(rental.damageCharge);
  const [note, setNote] = useState(rental.damageNote || '');
  const [decision, setDecision] = useState('');
  const [error, setError] = useState('');

  const dispute = rental.dispute?.status ? rental.dispute : null;
  const isOpen = dispute?.status === 'open';

  const save = async (e) => {
    e.preventDefault();
    setError('');
    try {
      const body = { damageCharge: Number(charge), damageNote: note };
      if (isOpen) body.resolution = decision; // the decision is shown to the customer
      await api.patch(`/admin/rentals/${rental._id}/damage`, body);
      setEditing(false);
      onChanged();
    } catch (err) {
      setError(getError(err));
    }
  };

  const inputClass = 'border border-gray-300 rounded-lg px-3 py-2 text-sm bg-white';

  return (
    <div className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">{rental.product?.name || 'Product removed'}</h3>
          <p className="text-sm text-gray-500">
            Customer: {rental.user?.name} &middot; {rental.user?.phone || 'no phone'} &middot; {rental.user?.email}
          </p>
          <p className="text-xs text-gray-400">Last update: {formatDate(rental.updatedAt)}</p>
        </div>
        <p className="text-xl font-bold text-red-600">{rupees(rental.damageCharge)}</p>
      </div>

      <p className="text-sm text-gray-600 mt-2">Note of the vendor: {rental.damageNote || 'no note'}</p>

      {isOpen && (
        <div className="mt-3 bg-yellow-50 border border-yellow-200 rounded-lg p-3 text-sm">
          <p className="font-medium text-yellow-900">Open dispute ({formatDate(dispute.raisedAt)})</p>
          <p className="text-yellow-800 mt-1">{dispute.reason}</p>
        </div>
      )}
      {dispute?.status === 'resolved' && (
        <div className="mt-3 bg-green-50 border border-green-200 rounded-lg p-3 text-sm">
          <p className="font-medium text-green-900">Dispute closed ({formatDate(dispute.resolvedAt)})</p>
          <p className="text-green-800 mt-1">Customer said: {dispute.reason}</p>
          <p className="text-green-800 mt-1">Decision: {dispute.resolution}</p>
        </div>
      )}

      {error && <p className="text-sm text-red-600 mt-2">{error}</p>}

      {editing ? (
        <form onSubmit={save} className="mt-3 grid sm:grid-cols-3 gap-2">
          {isOpen && (
            <textarea
              value={decision}
              onChange={(e) => setDecision(e.target.value)}
              placeholder="Your decision for the customer (required)"
              required
              maxLength={500}
              rows={2}
              className={`${inputClass} sm:col-span-3`}
            />
          )}
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Damage note" className={`${inputClass} sm:col-span-2`} />
          <input type="number" min="0" value={charge} onChange={(e) => setCharge(e.target.value)} required aria-label="Damage charge" className={inputClass} />
          <div className="sm:col-span-3 flex gap-2">
            <button className="btn btn-sm">{isOpen ? 'Settle dispute' : 'Save'}</button>
            <button type="button" onClick={() => setEditing(false)} className="text-sm border border-gray-300 px-3 py-1.5 rounded-lg">
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <button onClick={() => setEditing(true)} className="mt-3 text-sm border border-gray-300 px-3 py-1.5 rounded-lg">
          {isOpen ? 'Decide the dispute' : 'Change charge'}
        </button>
      )}
    </div>
  );
}

export default function AdminClaims() {
  const [claims, setClaims] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    api
      .get('/admin/damage-claims')
      .then((res) => setClaims(res.data))
      .catch((err) => setError(getError(err)))
      .finally(() => setLoading(false));
  }, [refresh]);

  const openCount = claims.filter((r) => r.dispute?.status === 'open').length;

  return (
    <div>
      <h2 className="text-xl font-semibold mb-1">Damage claims and disputes</h2>
      {!loading && (
        <p className="text-sm text-gray-500 mb-4">
          {openCount === 0 ? 'No open disputes.' : `${openCount} open ${openCount === 1 ? 'dispute' : 'disputes'} (shown first).`}
        </p>
      )}

      {loading && <p>Loading...</p>}
      {error && <p className="text-red-600">{error}</p>}
      {!loading && !error && claims.length === 0 && <p className="text-gray-500">No damage claims.</p>}

      <div className="space-y-3">
        {claims.map((r) => (
          <ClaimCard key={r._id} rental={r} onChanged={() => setRefresh((n) => n + 1)} />
        ))}
      </div>
    </div>
  );
}