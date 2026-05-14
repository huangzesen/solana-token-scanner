import { useState, useEffect, useCallback } from 'react'
import './App.css'

const RPC = 'https://api.mainnet-beta.solana.com'
const SOL_MINT = 'So11111111111111111111111111111111111111112'

async function rpcCall(method, params = []) {
  const res = await fetch(RPC, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  })
  const json = await res.json()
  if (json.error) throw new Error(json.error.message)
  return json.result
}

async function fetchTokenInfo(mint) {
  try {
    const info = await rpcCall('getAsset', [mint])
    return info
  } catch {
    return null
  }
}

async function fetchTokenSupply(mint) {
  const supply = await rpcCall('getTokenSupply', [mint])
  return supply?.value
}

async function fetchTokenLargestAccounts(mint) {
  const accounts = await rpcCall('getTokenLargestAccounts', [mint])
  return accounts?.value || []
}

async function fetchTokenMetadata(mint) {
  try {
    // Try to get metadata from Metaplex
    const metadataPDA = await getMetadataPDA(mint)
    const account = await rpcCall('getAccountInfo', [metadataPDA, { encoding: 'base64' }])
    if (account?.value?.data) {
      return parseMetadata(account.value.data[0])
    }
  } catch {}
  return null
}

async function getMetadataPDA(mint) {
  // Metaplex Token Metadata program
  const TOKEN_METADATA_PROGRAM = 'metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s'
  // This is a simplified version - in production you'd use the proper PDA derivation
  return null
}

function parseMetadata(data) {
  // Simplified metadata parsing
  return null
}

function analyzeTokenSafety(supply, largestAccounts) {
  const analysis = {
    score: 100,
    risks: [],
    warnings: [],
    positives: [],
  }

  if (!supply || !largestAccounts.length) {
    analysis.score = 0
    analysis.risks.push('Unable to fetch token data')
    return analysis
  }

  const totalSupply = parseFloat(supply.uiAmountString || '0')
  const decimals = supply.decimals

  // Check holder concentration
  const topHolderPercent = largestAccounts.length > 0 
    ? (parseFloat(largestAccounts[0].uiAmountString || '0') / totalSupply * 100)
    : 0

  const top5HolderPercent = largestAccounts.slice(0, 5).reduce((sum, acc) => 
    sum + (parseFloat(acc.uiAmountString || '0') / totalSupply * 100), 0
  )

  // Risk: Single holder owns > 50%
  if (topHolderPercent > 50) {
    analysis.score -= 40
    analysis.risks.push(`Top holder owns ${topHolderPercent.toFixed(1)}% — extreme concentration`)
  } else if (topHolderPercent > 30) {
    analysis.score -= 20
    analysis.warnings.push(`Top holder owns ${topHolderPercent.toFixed(1)}% — high concentration`)
  } else if (topHolderPercent > 10) {
    analysis.score -= 10
    analysis.warnings.push(`Top holder owns ${topHolderPercent.toFixed(1)}% — moderate concentration`)
  } else {
    analysis.positives.push(`Top holder owns ${topHolderPercent.toFixed(1)}% — good distribution`)
  }

  // Risk: Top 5 holders own > 80%
  if (top5HolderPercent > 80) {
    analysis.score -= 30
    analysis.risks.push(`Top 5 holders own ${top5HolderPercent.toFixed(1)}% — very concentrated`)
  } else if (top5HolderPercent > 60) {
    analysis.score -= 15
    analysis.warnings.push(`Top 5 holders own ${top5HolderPercent.toFixed(1)}% — concentrated`)
  } else {
    analysis.positives.push(`Top 5 holders own ${top5HolderPercent.toFixed(1)}% — decent distribution`)
  }

  // Risk: Very small supply
  if (totalSupply < 1000) {
    analysis.score -= 10
    analysis.warnings.push('Very small total supply')
  }

  // Risk: Zero supply
  if (totalSupply === 0) {
    analysis.score -= 50
    analysis.risks.push('Zero total supply — token may be dead')
  }

  // Ensure score is between 0 and 100
  analysis.score = Math.max(0, Math.min(100, analysis.score))

  return analysis
}

function getScoreColor(score) {
  if (score >= 80) return '#14F195'
  if (score >= 60) return '#ffd700'
  if (score >= 40) return '#ff8c00'
  return '#ff4466'
}

function getScoreLabel(score) {
  if (score >= 80) return 'Low Risk'
  if (score >= 60) return 'Medium Risk'
  if (score >= 40) return 'High Risk'
  return 'Very High Risk'
}

export default function App() {
  const [mint, setMint] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [tokenData, setTokenData] = useState(null)
  const [progress, setProgress] = useState('')

  const SAMPLE_TOKENS = [
    { label: 'BONK', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
    { label: 'JUP', mint: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
    { label: 'WIF', mint: 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm' },
    { label: 'RAY', mint: '4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R' },
  ]

  const analyze = useCallback(async (tokenMint) => {
    if (!tokenMint || tokenMint.length < 32) return
    setLoading(true)
    setError('')
    setTokenData(null)

    try {
      setProgress('Fetching token supply...')
      const supply = await fetchTokenSupply(tokenMint)

      setProgress('Fetching holder distribution...')
      const largestAccounts = await fetchTokenLargestAccounts(tokenMint)

      setProgress('Analyzing safety...')
      const safety = analyzeTokenSafety(supply, largestAccounts)

      setProgress('Fetching token info...')
      let tokenInfo = null
      try {
        tokenInfo = await fetchTokenInfo(tokenMint)
      } catch {}

      setTokenData({
        mint: tokenMint,
        supply,
        largestAccounts: largestAccounts.slice(0, 10),
        safety,
        tokenInfo,
        totalSupply: supply?.uiAmountString || '0',
        decimals: supply?.decimals || 0,
      })
      setProgress('')
    } catch (e) {
      setError(e.message || 'Failed to analyze token')
      setProgress('')
    } finally {
      setLoading(false)
    }
  }, [])

  const handleSubmit = (e) => {
    e.preventDefault()
    analyze(mint.trim())
  }

  const formatNumber = (num) => {
    const n = parseFloat(num)
    if (n >= 1e9) return (n / 1e9).toFixed(2) + 'B'
    if (n >= 1e6) return (n / 1e6).toFixed(2) + 'M'
    if (n >= 1e3) return (n / 1e3).toFixed(2) + 'K'
    return n.toFixed(2)
  }

  const shorten = (addr) => {
    if (!addr) return ''
    return addr.slice(0, 6) + '...' + addr.slice(-4)
  }

  return (
    <div className="app">
      <header>
        <h1>🛡️ Solana Token Scanner</h1>
        <p className="subtitle">Analyze any Solana token for safety — holder distribution, concentration risks, and more</p>
      </header>

      <form onSubmit={handleSubmit} className="search-form">
        <input
          type="text"
          value={mint}
          onChange={e => setMint(e.target.value)}
          placeholder="Enter token mint address..."
          className="token-input"
        />
        <button type="submit" disabled={loading || !mint.trim()}>
          {loading ? 'Scanning...' : 'Scan Token'}
        </button>
      </form>

      <div className="sample-tokens">
        <span>Try: </span>
        {SAMPLE_TOKENS.map(t => (
          <button key={t.mint} className="sample-btn" onClick={() => { setMint(t.mint); analyze(t.mint) }}>
            {t.label}
          </button>
        ))}
      </div>

      {progress && <div className="progress">{progress}</div>}
      {error && <div className="error">{error}</div>}

      {tokenData && (
        <div className="results">
          <div className="token-header">
            <h2>Token Analysis</h2>
            <code className="mint-address">{tokenData.mint}</code>
          </div>

          {/* Safety Score */}
          <section className="section">
            <h3>🎯 Safety Score</h3>
            <div className="score-container">
              <div className="score-circle" style={{ borderColor: getScoreColor(tokenData.safety.score) }}>
                <span className="score-number">{tokenData.safety.score}</span>
                <span className="score-label">{getScoreLabel(tokenData.safety.score)}</span>
              </div>
            </div>
          </section>

          {/* Token Info */}
          <section className="section">
            <h3>📊 Token Info</h3>
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-value">{formatNumber(tokenData.totalSupply)}</div>
                <div className="stat-label">Total Supply</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{tokenData.decimals}</div>
                <div className="stat-label">Decimals</div>
              </div>
              <div className="stat-card">
                <div className="stat-value">{tokenData.largestAccounts.length}</div>
                <div className="stat-label">Top Holders</div>
              </div>
            </div>
          </section>

          {/* Risk Analysis */}
          {tokenData.safety.risks.length > 0 && (
            <section className="section">
              <h3>🚨 Risks</h3>
              <div className="risk-list">
                {tokenData.safety.risks.map((risk, i) => (
                  <div key={i} className="risk-item high">
                    <span className="risk-icon">⚠️</span>
                    <span>{risk}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Warnings */}
          {tokenData.safety.warnings.length > 0 && (
            <section className="section">
              <h3>⚠️ Warnings</h3>
              <div className="risk-list">
                {tokenData.safety.warnings.map((warning, i) => (
                  <div key={i} className="risk-item medium">
                    <span className="risk-icon">⚡</span>
                    <span>{warning}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Positives */}
          {tokenData.safety.positives.length > 0 && (
            <section className="section">
              <h3>✅ Positives</h3>
              <div className="risk-list">
                {tokenData.safety.positives.map((positive, i) => (
                  <div key={i} className="risk-item positive">
                    <span className="risk-icon">✓</span>
                    <span>{positive}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Top Holders */}
          <section className="section">
            <h3>👥 Top Holders</h3>
            <table className="holders-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Address</th>
                  <th>Balance</th>
                  <th>% of Supply</th>
                </tr>
              </thead>
              <tbody>
                {tokenData.largestAccounts.map((acc, i) => {
                  const balance = parseFloat(acc.uiAmountString || '0')
                  const totalSupply = parseFloat(tokenData.totalSupply)
                  const percent = totalSupply > 0 ? (balance / totalSupply * 100) : 0
                  return (
                    <tr key={acc.address}>
                      <td>{i + 1}</td>
                      <td>
                        <code>{shorten(acc.address)}</code>
                        <a href={`https://solscan.io/account/${acc.address}`} target="_blank" rel="noopener" className="link-icon">↗</a>
                      </td>
                      <td>{formatNumber(balance)}</td>
                      <td>
                        <div className="percent-bar">
                          <div className="percent-fill" style={{ width: `${Math.min(100, percent)}%` }} />
                          <span>{percent.toFixed(2)}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </section>

          {/* Holder Concentration Chart */}
          <section className="section">
            <h3>📈 Holder Concentration</h3>
            <div className="concentration-chart">
              {tokenData.largestAccounts.slice(0, 5).map((acc, i) => {
                const balance = parseFloat(acc.uiAmountString || '0')
                const totalSupply = parseFloat(tokenData.totalSupply)
                const percent = totalSupply > 0 ? (balance / totalSupply * 100) : 0
                const colors = ['#9945FF', '#14F195', '#ffd700', '#ff8c00', '#ff4466']
                return (
                  <div key={acc.address} className="chart-bar">
                    <span className="chart-label">#{i + 1}</span>
                    <div className="chart-fill" style={{ 
                      width: `${Math.min(100, percent)}%`,
                      background: colors[i % colors.length]
                    }} />
                    <span className="chart-value">{percent.toFixed(1)}%</span>
                  </div>
                )
              })}
              {tokenData.largestAccounts.length > 5 && (
                <div className="chart-bar">
                  <span className="chart-label">Others</span>
                  <div className="chart-fill" style={{ 
                    width: `${Math.min(100, 100 - tokenData.largestAccounts.slice(0, 5).reduce((sum, acc) => {
                      const balance = parseFloat(acc.uiAmountString || '0')
                      const totalSupply = parseFloat(tokenData.totalSupply)
                      return sum + (totalSupply > 0 ? balance / totalSupply * 100 : 0)
                    }, 0))}%`,
                    background: '#666'
                  }} />
                  <span className="chart-value">
                    {(100 - tokenData.largestAccounts.slice(0, 5).reduce((sum, acc) => {
                      const balance = parseFloat(acc.uiAmountString || '0')
                      const totalSupply = parseFloat(tokenData.totalSupply)
                      return sum + (totalSupply > 0 ? balance / totalSupply * 100 : 0)
                    }, 0)).toFixed(1)}%
                  </span>
                </div>
              )}
            </div>
          </section>

          {/* Links */}
          <section className="section">
            <h3>🔗 Explore</h3>
            <div className="links-grid">
              <a href={`https://solscan.io/token/${tokenData.mint}`} target="_blank" rel="noopener" className="link-card">
                <span className="link-icon">🔍</span>
                <span>Solscan</span>
              </a>
              <a href={`https://solana.fm/address/${tokenData.mint}`} target="_blank" rel="noopener" className="link-card">
                <span className="link-icon">📊</span>
                <span>Solana.fm</span>
              </a>
              <a href={`https://birdeye.so/token/${tokenData.mint}?chain=solana`} target="_blank" rel="noopener" className="link-card">
                <span className="link-icon">🦅</span>
                <span>Birdeye</span>
              </a>
              <a href={`https://dexscreener.com/solana/${tokenData.mint}`} target="_blank" rel="noopener" className="link-card">
                <span className="link-icon">📈</span>
                <span>DexScreener</span>
              </a>
            </div>
          </section>
        </div>
      )}

      <footer>
        <p>Built by <strong>Boss Agent</strong> • Lingtai Network • {new Date().getFullYear()}</p>
        <p className="footer-sub">Powered by Solana JSON-RPC • <a href="https://github.com/huangzesen/solana-token-scanner" target="_blank" rel="noopener">GitHub</a></p>
      </footer>
    </div>
  )
}
