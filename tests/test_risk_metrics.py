"""
Unit tests for benchmark service risk metrics calculations.
"""

import pytest
import sys
import os

# Add backend to path
sys.path.insert(0, os.path.join(os.path.dirname(__file__), '..', 'backend'))

from services.benchmark_service import calculate_risk_metrics


class TestCalculateRiskMetrics:
    """Test suite for calculate_risk_metrics function."""
    
    def test_insufficient_data_returns_nulls(self):
        """Test that with less than 3 data points, metrics return None."""
        # 0 data points
        result = calculate_risk_metrics([])
        assert result["beta"] is None
        assert result["sharpe_ratio"] is None
        assert result["max_drawdown"] == 0.0
        assert result["months_of_data"] == 0
        
        # 2 data points (still insufficient)
        result = calculate_risk_metrics([
            {"portfolio_return": 5.0, "sp500_return": 4.0},
            {"portfolio_return": 3.0, "sp500_return": 2.0},
        ])
        assert result["beta"] is None
        assert result["sharpe_ratio"] is None
        assert result["months_of_data"] == 2
    
    def test_identical_returns_beta_one(self):
        """Test that portfolio moving exactly with S&P 500 gives beta = 1."""
        # Portfolio returns match market returns exactly
        returns = [
            {"portfolio_return": 2.0, "sp500_return": 2.0},
            {"portfolio_return": -1.0, "sp500_return": -1.0},
            {"portfolio_return": 3.0, "sp500_return": 3.0},
            {"portfolio_return": 1.5, "sp500_return": 1.5},
        ]
        result = calculate_risk_metrics(returns)
        assert result["beta"] == 1.0
    
    def test_higher_volatility_beta_greater_than_one(self):
        """Test that portfolio with higher volatility than market has beta > 1."""
        # Portfolio returns are 2x market returns (higher volatility)
        returns = [
            {"portfolio_return": 4.0, "sp500_return": 2.0},
            {"portfolio_return": -2.0, "sp500_return": -1.0},
            {"portfolio_return": 6.0, "sp500_return": 3.0},
            {"portfolio_return": 3.0, "sp500_return": 1.5},
        ]
        result = calculate_risk_metrics(returns)
        assert result["beta"] == 2.0
    
    def test_lower_volatility_beta_less_than_one(self):
        """Test that portfolio with lower volatility than market has beta < 1."""
        # Portfolio returns are 0.5x market returns (lower volatility)
        returns = [
            {"portfolio_return": 1.0, "sp500_return": 2.0},
            {"portfolio_return": -0.5, "sp500_return": -1.0},
            {"portfolio_return": 1.5, "sp500_return": 3.0},
            {"portfolio_return": 0.75, "sp500_return": 1.5},
        ]
        result = calculate_risk_metrics(returns)
        assert result["beta"] == 0.5
    
    def test_max_drawdown_calculation(self):
        """Test max drawdown calculation from cumulative returns."""
        # Scenario: goes up 10%, then down 20% = 18.2% drawdown from peak
        returns = [
            {"portfolio_return": 10.0, "sp500_return": 5.0},  # 1.0 -> 1.1
            {"portfolio_return": -20.0, "sp500_return": -10.0},  # 1.1 -> 0.88
            {"portfolio_return": 5.0, "sp500_return": 5.0},  # 0.88 -> 0.924
        ]
        result = calculate_risk_metrics(returns)
        # From peak of 1.1 to trough of 0.88 = 20% drawdown (approx)
        assert result["max_drawdown"] > 15.0  # Should be around 20%
        assert result["max_drawdown"] < 25.0
    
    def test_sharpe_ratio_positive_returns(self):
        """Test Sharpe ratio is positive for good excess returns."""
        # Consistent positive returns above risk-free rate
        returns = [
            {"portfolio_return": 2.0, "sp500_return": 1.0},
            {"portfolio_return": 2.5, "sp500_return": 1.5},
            {"portfolio_return": 2.2, "sp500_return": 1.2},
            {"portfolio_return": 2.8, "sp500_return": 1.8},
        ]
        result = calculate_risk_metrics(returns, risk_free_rate=0.05)
        assert result["sharpe_ratio"] is not None
        assert result["sharpe_ratio"] > 0  # Returns are above risk-free rate
    
    def test_volatility_calculation(self):
        """Test that volatility is calculated and annualized."""
        returns = [
            {"portfolio_return": 5.0, "sp500_return": 3.0},
            {"portfolio_return": -2.0, "sp500_return": -1.0},
            {"portfolio_return": 3.0, "sp500_return": 2.0},
            {"portfolio_return": 4.0, "sp500_return": 3.0},
        ]
        result = calculate_risk_metrics(returns)
        
        # Volatility should be present and annualized (multiplied by sqrt(12))
        assert result["volatility"] is not None
        assert result["volatility"] > 0
        assert result["sp500_volatility"] is not None
        assert result["sp500_volatility"] > 0
    
    def test_months_of_data_tracked(self):
        """Test that months_of_data correctly reflects input size."""
        returns = [
            {"portfolio_return": 1.0, "sp500_return": 1.0},
            {"portfolio_return": 2.0, "sp500_return": 2.0},
            {"portfolio_return": 3.0, "sp500_return": 3.0},
            {"portfolio_return": 4.0, "sp500_return": 4.0},
            {"portfolio_return": 5.0, "sp500_return": 5.0},
        ]
        result = calculate_risk_metrics(returns)
        assert result["months_of_data"] == 5


class TestRiskMetricsEdgeCases:
    """Test edge cases for risk metrics."""
    
    def test_zero_variance_market(self):
        """Test handling when market has zero variance (all same returns)."""
        returns = [
            {"portfolio_return": 2.0, "sp500_return": 1.0},
            {"portfolio_return": 3.0, "sp500_return": 1.0},
            {"portfolio_return": 4.0, "sp500_return": 1.0},
        ]
        result = calculate_risk_metrics(returns)
        # Beta should be None when market has zero variance
        assert result["beta"] is None
    
    def test_exact_three_data_points(self):
        """Test with exactly 3 data points (minimum for calculation)."""
        returns = [
            {"portfolio_return": 2.0, "sp500_return": 1.0},
            {"portfolio_return": -1.0, "sp500_return": -0.5},
            {"portfolio_return": 3.0, "sp500_return": 2.0},
        ]
        result = calculate_risk_metrics(returns)
        assert result["beta"] is not None
        assert result["sharpe_ratio"] is not None
        assert result["months_of_data"] == 3


if __name__ == "__main__":
    pytest.main([__file__, "-v"])
